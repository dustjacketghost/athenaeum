import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeriesRecapResponse, SeriesStorySoFar, StoryGuideWebContent, StoryRecap } from '@bookorbit/types'

const api = vi.hoisted(() => ({
  getSeriesRecap: vi.fn<(bookId: number) => Promise<SeriesRecapResponse>>(),
  writeStoryRecap: vi.fn<(bookId: number) => Promise<StoryRecap>>(),
  getStoryGuideContent: vi.fn<(bookId: number) => Promise<StoryGuideWebContent | null>>(),
  writeStorySoFar: vi.fn<(bookId: number, seriesId: number) => Promise<SeriesStorySoFar>>(),
}))

vi.mock('../api/story-recap.api', () => api)

import SeriesRecapPanel from './SeriesRecapPanel.vue'

enableAutoUnmount(afterEach)

const recap: StoryRecap = {
  text: 'Mara left the farm and joined the guard.\n\nWhere things stand:\n- Mara guards the gate.\n- Tomas is missing.',
  writtenAt: '2026-12-01T10:00:00.000Z',
  outdated: false,
}

function response(overrides: Partial<SeriesRecapResponse> = {}): SeriesRecapResponse {
  return {
    canWrite: true,
    series: [
      {
        seriesId: 1,
        seriesName: 'Roads',
        seriesIndex: '3',
        earlier: [
          { bookId: 11, title: 'The First Road', seriesIndex: '1', hasGuide: false, recap: null, cast: [] },
          { bookId: 12, title: 'The Second Road', seriesIndex: '2', hasGuide: true, recap: null, cast: [] },
        ],
        storySoFar: null,
      },
    ],
    ...overrides,
  }
}

function mountPanel() {
  return mount(SeriesRecapPanel, {
    props: { bookId: 13, seriesNames: ['Roads'] },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('SeriesRecapPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('lists the nearest earlier book first and opens it', async () => {
    api.getSeriesRecap.mockResolvedValue(response())
    const wrapper = mountPanel()
    await flushPromises()

    const books = wrapper.findAll('[data-testid="series-recap-book"]')
    expect(wrapper.text()).toContain('Previously in Roads')
    expect(books.map((book) => book.text())).toEqual([expect.stringContaining('The Second Road'), expect.stringContaining('The First Road')])
    expect(books[0]!.find('[data-testid="series-recap-write"]').exists()).toBe(true)
    expect(books[1]!.find('[data-testid="series-recap-write"]').exists()).toBe(false)
  })

  it('writes a recap and shows it with where things stand', async () => {
    api.getSeriesRecap.mockResolvedValue(response())
    api.writeStoryRecap.mockResolvedValue(recap)
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.find('[data-testid="series-recap-write"]').trigger('click')
    await flushPromises()

    expect(api.writeStoryRecap).toHaveBeenCalledWith(12)
    expect(wrapper.find('[data-testid="series-recap-text"]').text()).toBe('Mara left the farm and joined the guard.')
    expect(wrapper.text()).toContain('Where things stand')
    expect(wrapper.findAll('li').map((li) => li.text())).toEqual(['Mara guards the gate.', 'Tomas is missing.'])
  })

  it('shows why writing failed', async () => {
    api.getSeriesRecap.mockResolvedValue(response())
    api.writeStoryRecap.mockRejectedValue(new Error('Budget used up'))
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.find('[data-testid="series-recap-write"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe('Budget used up')
  })

  it('asks a reader who cannot write recaps to wait for one', async () => {
    api.getSeriesRecap.mockResolvedValue(response({ canWrite: false }))
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.find('[data-testid="series-recap-write"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Someone who can build story guides can write one')
  })

  it('says so on the first book of a series', async () => {
    api.getSeriesRecap.mockResolvedValue(response({ series: [] }))
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('This is the first book in Roads')
  })

  it('loads the chapter summaries when asked', async () => {
    api.getSeriesRecap.mockResolvedValue(response())
    api.getStoryGuideContent.mockResolvedValue({
      bookId: 12,
      fileId: 120,
      guide: {
        sections: [{ s: 1, title: 'Chapter One', chars: 1, h: 'a' }],
        summaries: [{ through: { s: 1, end: true }, text: 'Mara leaves.' }],
      } as StoryGuideWebContent['guide'],
    })
    const wrapper = mountPanel()
    await flushPromises()

    const toggle = wrapper.findAll('button').find((button) => button.text() === 'Chapter by chapter')!
    await toggle.trigger('click')
    await flushPromises()

    expect(api.getStoryGuideContent).toHaveBeenCalledWith(12)
    expect(wrapper.text()).toContain('Chapter One')
    expect(wrapper.text()).toContain('Mara leaves.')
  })

  describe('the story so far', () => {
    function twoGuides(overrides: Partial<SeriesRecapResponse['series'][number]> = {}): SeriesRecapResponse {
      return {
        canWrite: true,
        series: [
          {
            seriesId: 1,
            seriesName: 'Roads',
            seriesIndex: '3',
            earlier: [
              {
                bookId: 11,
                title: 'The First Road',
                seriesIndex: '1',
                hasGuide: true,
                recap,
                cast: [
                  {
                    name: 'Mara',
                    kind: 'character',
                    aliases: [],
                    note: 'A guard at the gate',
                    ties: [{ type: 'sibling_of', outgoing: true, symmetric: true, group: 'family', label: 'sibling of', otherName: 'Tomas' }],
                  },
                ],
              },
              { bookId: 12, title: 'The Second Road', seriesIndex: '2', hasGuide: true, recap: null, cast: [] },
            ],
            storySoFar: null,
            ...overrides,
          },
        ],
      }
    }

    it('writes the missing book recap first, then the story so far', async () => {
      api.getSeriesRecap
        .mockResolvedValueOnce(twoGuides())
        .mockResolvedValue(
          twoGuides({ storySoFar: { text: 'In The First Road, Mara left.', writtenAt: '2026-12-10T10:00:00.000Z', outdated: false, bookCount: 2 } }),
        )
      api.writeStoryRecap.mockResolvedValue(recap)
      api.writeStorySoFar.mockResolvedValue({
        text: 'In The First Road, Mara left.',
        writtenAt: '2026-12-10T10:00:00.000Z',
        outdated: false,
        bookCount: 2,
      })
      const wrapper = mountPanel()
      await flushPromises()

      expect(wrapper.find('[data-testid="story-so-far"]').text()).toContain('Books 1 to 2')
      await wrapper.find('[data-testid="story-so-far-write"]').trigger('click')
      await flushPromises()

      expect(api.writeStoryRecap).toHaveBeenCalledWith(12)
      expect(api.writeStorySoFar).toHaveBeenCalledWith(13, 1)
      expect(wrapper.find('[data-testid="story-so-far-text"]').text()).toBe('In The First Road, Mara left.')
      expect(wrapper.find('[data-testid="story-so-far-text"] [data-testid="recap-name"]').text()).toBe('Mara')
    })

    it('is not offered with fewer than two earlier guides', async () => {
      api.getSeriesRecap.mockResolvedValue(response())
      const wrapper = mountPanel()
      await flushPromises()
      expect(wrapper.find('[data-testid="story-so-far"]').exists()).toBe(false)
    })
  })
})
