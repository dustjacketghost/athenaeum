import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RomanceIoLinkedBook, RomanceIoLinksPage } from '@bookorbit/types'
import { romanceIoReviewCount } from '../../composables/useRomanceIoLinks'
import RomanceIoAgeGroupFilter from '../RomanceIoAgeGroupFilter.vue'
import RomanceIoLinkedBooks from '../RomanceIoLinkedBooks.vue'

const { api, toast } = vi.hoisted(() => ({
  api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(),
  toast: { success: vi.fn<(text: string) => void>(), error: vi.fn<(text: string) => void>() },
}))
vi.mock('@/lib/api', () => ({ api }))
vi.mock('vue-sonner', () => ({ toast }))

const BASE = '/api/v1/explicit-content/romance-io/links'
const AT = '2026-12-31T10:00:00.000Z'
const book = (bookId: number, title: string, over: Partial<RomanceIoLinkedBook> = {}): RomanceIoLinkedBook => ({
  bookId,
  title,
  authorName: 'Theo Marsh',
  ageGroupId: null,
  url: null,
  result: { state: 'no_match', checkedAt: AT },
  ...over,
})

let page: RomanceIoLinksPage
let answers: Record<string, { status?: number; body: unknown }>

beforeEach(() => {
  vi.clearAllMocks()
  page = { items: [book(1, 'Owls'), book(2, 'Ferrets')], page: 1, pageSize: 25, counts: { review: 40, linked: 3, ignored: 1 }, active: true }
  answers = {}
  api.mockImplementation(async (url) => {
    const path = url.split('?')[0]!
    const answer = answers[path] ?? { body: path === BASE ? page : path.endsWith('/age-groups') ? [] : {} }
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 })
  })
})

async function open(): Promise<VueWrapper> {
  const wrapper = mount(RomanceIoLinkedBooks)
  await flushPromises()
  return wrapper
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((entry) => entry.text() === text)!
const sent = (method: string) =>
  api.mock.calls.filter(([, init]) => init?.method === method).map(([url, init]) => [url, JSON.parse(String(init!.body))])
const listCalls = () => api.mock.calls.map(([url]) => url).filter((url) => url.startsWith(`${BASE}?`))

describe('RomanceIoLinkedBooks', () => {
  it('ignores the ticked books, or everything that fits', async () => {
    const wrapper = await open()
    answers[`${BASE}/ignore`] = { body: { changed: 1 } }
    await wrapper.find('input[aria-label="Select Owls"]').setValue(true)
    expect(wrapper.find('[data-testid="romance-io-selection"]').text()).toContain('1 selected')
    await button(wrapper, 'Ignore').trigger('click')
    await flushPromises()
    expect(sent('POST')).toEqual([[`${BASE}/ignore`, { ignored: true, bookIds: [1] }]])
    expect(toast.success).toHaveBeenCalledWith('1 book ignored')
    expect(wrapper.find('[data-testid="romance-io-selection"]').exists()).toBe(false)

    await wrapper.find('input[aria-label="Select Owls"]').setValue(true)
    await button(wrapper, 'Select all 40').trigger('click')
    expect(wrapper.find('[data-testid="romance-io-selection"]').text()).toContain('40 selected')
    await button(wrapper, 'Ignore').trigger('click')
    await flushPromises()
    expect(sent('POST').at(-1)).toEqual([`${BASE}/ignore`, { ignored: true, filter: {} }])
  })

  it('never ignores more than the list on screen after the search changes', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await open()
      const input = wrapper.find('input[type="search"]')
      await input.setValue('owl')
      await vi.advanceTimersByTimeAsync(300)
      await wrapper.find('input[aria-label="Select Owls"]').setValue(true)
      await input.setValue('')
      expect(wrapper.find('[data-testid="romance-io-selection"]').exists()).toBe(false)
      await wrapper.find('input[aria-label="Select Owls"]').setValue(true)
      await button(wrapper, 'Select all 40').trigger('click')
      await button(wrapper, 'Ignore').trigger('click')
      expect(sent('POST')).toEqual([[`${BASE}/ignore`, { ignored: true, filter: { q: 'owl' } }]])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the age group filter when nothing fits it', async () => {
    const wrapper = await open()
    page = { ...page, items: [], counts: { review: 0, linked: 0, ignored: 0 } }
    wrapper.findComponent(RomanceIoAgeGroupFilter).vm.$emit('update:modelValue', 2)
    await flushPromises()
    expect(listCalls().at(-1)).toContain('ageGroupId=2')
    expect(wrapper.findComponent(RomanceIoAgeGroupFilter).exists()).toBe(true)
  })

  it('keeps the ticks when saving fails', async () => {
    const wrapper = await open()
    answers[`${BASE}/ignore`] = { status: 500, body: {} }
    await wrapper.find('input[aria-label="Select Owls"]').setValue(true)
    await button(wrapper, 'Ignore').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Failed to save')
    expect(wrapper.find('[data-testid="romance-io-selection"]').text()).toContain('1 selected')
  })

  it('counts again after linking from a narrowed list, and says when a search failed', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await open()
      await wrapper.find('input[type="search"]').setValue('owl')
      await vi.advanceTimersByTimeAsync(300)
      await wrapper.find('button[aria-expanded]').trigger('click')
      answers[`${BASE}/search`] = { status: 500, body: {} }
      await wrapper.findAll('form')[0]!.trigger('submit')
      await flushPromises()
      expect(toast.error).toHaveBeenCalledWith('Search failed')
      const form = wrapper.findAll('form')[1]!
      await form.find('input').setValue('abc')
      page = { ...page, counts: { ...page.counts, review: 39 } }
      await form.trigger('submit')
      await flushPromises()
      expect(listCalls().at(-1)).not.toContain('q=')
      expect(romanceIoReviewCount.value).toBe(39)
    } finally {
      vi.useRealTimers()
    }
  })

  it('links a book picked from a search', async () => {
    const wrapper = await open()
    answers[`${BASE}/search`] = { body: [{ id: 'abc', title: 'The Owls', authors: ['T. Marsh'], level: 4, url: null }] }
    await wrapper.find('button[aria-expanded]').trigger('click')
    await wrapper.findAll('form')[0]!.trigger('submit')
    await flushPromises()
    expect(api.mock.calls.map(([url]) => url)).toContain(`${BASE}/search?title=Owls&author=Theo+Marsh`)
    expect(wrapper.find('li li').text()).toContain('4/5')
    const before = listCalls().length
    await wrapper.find('li li button').trigger('click')
    await flushPromises()
    expect(sent('PUT')).toEqual([[`${BASE}/1`, { romanceIo: 'abc' }]])
    expect(listCalls()).toHaveLength(before + 1)
    expect(wrapper.find('[data-testid="romance-io-match-panel"]').exists()).toBe(false)
  })

  it.each([
    [404, 'Could not find that Romance.io book'],
    [503, 'Romance.io is not answering right now. Try again later.'],
  ])('says why a pasted link was refused (%i)', async (status, text) => {
    const wrapper = await open()
    answers[`${BASE}/1`] = { status, body: {} }
    await wrapper.find('button[aria-expanded]').trigger('click')
    const form = wrapper.findAll('form')[1]!
    await form.find('input').setValue(' https://www.romance.io/books/x ')
    await form.trigger('submit')
    await flushPromises()
    expect(sent('PUT')).toEqual([[`${BASE}/1`, { romanceIo: 'https://www.romance.io/books/x' }]])
    expect(toast.error).toHaveBeenCalledWith(text)
    expect(wrapper.find('[data-testid="romance-io-match-panel"]').exists()).toBe(true)
  })

  it('shows levels without tick boxes in Linked, and a way back in Ignored', async () => {
    const wrapper = await open()
    page = { ...page, items: [book(3, 'Salt', { url: 'https://r.test/3', result: { state: 'level', level: 2, label: 'x', checkedAt: AT } })] }
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toContain('view=linked')
    expect(wrapper.find('[data-testid="romance-io-status"]').text()).toBe('2/5')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    await wrapper.find('button[aria-expanded]').trigger('click')
    expect(wrapper.find('a[href="https://r.test/3"]').text()).toBe('Open on Romance.io')
    expect(button(wrapper, 'Ignore')).toBeUndefined()

    page = { ...page, items: [book(1, 'Owls')], active: false }
    answers[`${BASE}/ignore`] = { body: { changed: 1 } }
    await wrapper.findAll('[role="tab"]')[2]!.trigger('click')
    await flushPromises()
    await wrapper.find('button[aria-expanded]').trigger('click')
    // Switched off, Romance.io can be neither searched nor linked to.
    expect(wrapper.find('form').exists()).toBe(false)
    await button(wrapper, 'Stop ignoring').trigger('click')
    await flushPromises()
    expect(sent('POST')).toEqual([[`${BASE}/ignore`, { ignored: false, bookIds: [1] }]])
  })
})
