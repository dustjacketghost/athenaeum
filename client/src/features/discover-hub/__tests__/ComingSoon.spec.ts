import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { Permission, type NewReleaseDetails, type NewReleaseItem, type NewReleasesOverview } from '@bookorbit/types'

interface ToastOptions {
  action?: { onClick: () => void }
}
const mocks = vi.hoisted(() => ({
  getNewReleases: vi.fn<() => Promise<NewReleasesOverview>>(),
  getNewReleaseDetails: vi.fn<(id: number) => Promise<NewReleaseDetails>>(),
  setNewReleaseHidden: vi.fn<(id: number, hidden: boolean) => Promise<void>>(),
  requestNewRelease: vi.fn<(id: number, formats?: string[]) => Promise<unknown>>(),
  unfollowForReleases: vi.fn<(id: number) => Promise<void>>(),
  followForReleases: vi.fn<(input: unknown) => Promise<unknown>>(),
  listReleaseFollows: vi.fn<() => Promise<unknown>>(),
  saveNewReleasesSettings: vi.fn<() => Promise<unknown>>(),
  followAllForReleases: vi.fn<() => Promise<unknown>>(),
  setFollowAutoRequest: vi.fn<() => Promise<unknown>>(),
}))
const toast = vi.hoisted(() =>
  Object.assign(vi.fn<(message: string, options?: ToastOptions) => void>(), {
    success: vi.fn<(message: string, options?: ToastOptions) => void>(),
    error: vi.fn<(message: string) => void>(),
  }),
)
vi.mock('vue-sonner', () => ({ toast }))
vi.mock('@/lib/api', () => ({ api: async () => ({ ok: true, json: async () => [] }) }))
vi.mock('@/features/auth/composables/useAuth', () => ({
  useAuth: () => ({ user: ref({ id: 7, permissions: [Permission.NewReleasesAccess, Permission.BookRequestAccess], settings: {} }) }),
}))
vi.mock('@/features/new-releases/api/new-releases', () => mocks)
vi.mock('@/features/new-releases/composables/useSeriesBooks', () => ({
  useSeriesBooks: () => ({ offerSeries: vi.fn<() => Promise<void>>(), showSeries: vi.fn<() => void>(), allowed: ref(true) }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn<() => Promise<void>>() }), RouterLink: { template: '<a><slot /></a>' } }))

import { useDisplaySettings } from '@/composables/useDisplaySettings'
import ComingSoon from '../components/ComingSoon.vue'

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

const slot = { template: '<div><slot/></div>' }
const stubs = {
  Sheet: { props: ['open'], template: '<div v-if="open" data-testid="sheet"><slot /></div>' },
  SheetContent: slot,
  SheetTitle: slot,
  SheetDescription: slot,
  SheetHeader: slot,
}

function release(id: number, title: string, day: string, more: Partial<NewReleaseItem> = {}): NewReleaseItem {
  return {
    id,
    title,
    authors: ['Jane Writer'],
    authorLinks: [{ name: 'Jane Writer', authorId: 7 }],
    seriesId: 9,
    providerIds: {},
    isbn13: null,
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    ebookDate: day,
    audiobookDate: null,
    releaseDate: day,
    matchedFollows: [{ id: 2, kind: 'author', name: 'Jane Writer' }],
    state: null,
    workKey: title.toLowerCase(),
    ...more,
  }
}
function overview(items: NewReleaseItem[], more: Partial<NewReleasesOverview> = {}): NewReleasesOverview {
  return {
    items,
    followCounts: { author: 1, series: 1 },
    sources: { hardcover: true, audible: true, google: false },
    server: { defaultFormat: 'both', defaultDelivery: 'suggest', language: 'en', languageStrict: false },
    user: { delivery: null, retentionDays: 30 },
    effectiveDelivery: 'suggest',
    lastCheckedAt: null,
    checking: false,
    pendingChecks: 0,
    ...more,
  }
}
const out = release(1, 'Out', '2027-02-26')
const next = release(2, 'Next', '2027-03-09', { audiobookDate: '2027-03-16', seriesName: 'The Saga', seriesIndex: 4 })
const twin = release(3, 'Twin', '2027-03-09', { audiobookDate: '2027-03-09' })

async function open() {
  const wrapper = mount(ComingSoon, { global: { stubs } })
  await flushPromises()
  return wrapper
}
const titles = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.findAll('[data-work-key]').map((card) => card.attributes('data-work-key'))

describe('Coming soon', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ now: new Date(2027, 2, 1), toFake: ['Date'] })
    mocks.getNewReleases.mockResolvedValue(overview([out, next, twin]))
    mocks.getNewReleaseDetails.mockResolvedValue({ description: '<p>The whole summary</p>', narrators: ['Sam Reader'], durationSeconds: 36000 })
    mocks.requestNewRelease.mockResolvedValue({ requested: ['ebook'], requestIds: [5] })
  })

  it('shelves books by release day, and says when a day has passed', async () => {
    const wrapper = await open()
    const days = wrapper.findAll('[data-testid="coming-soon-day"]')
    expect(days.map((day) => day.get('h2').text())).toEqual(['Fri26Out now', 'Tue9Mar'])
    expect(days[1]!.findAll('[data-work-key]')).toHaveLength(2)
  })

  it('names each format’s day on the cover, with a date of its own only for the later one', async () => {
    const wrapper = await open()
    const chips = (key: string) =>
      wrapper
        .findAll(`[data-work-key="${key}"] [data-testid="discover-card-date"]`)
        .map((chip) => [chip.attributes('title'), chip.findAll('svg').length])
    expect(chips('next')).toEqual([
      ['Ebook, Mar 9', 1],
      ['Audiobook, Mar 16', 1],
    ])
    expect(chips('twin')).toEqual([['Ebook and Audiobook, Mar 9', 2]])
  })

  it('follows the cover style with the matching cover, in the grid and on the card', async () => {
    const { coverStyle } = useDisplaySettings()
    mocks.getNewReleases.mockResolvedValue(
      overview([release(4, 'Both', '2027-03-09', { coverUrl: 'https://a.example/tall.jpg', otherCoverUrl: 'https://a.example/square.jpg' })]),
    )
    const wrapper = await open()
    const shown = (part: string) => wrapper.get(part).html()
    expect(shown('[data-work-key="both"]')).toContain('tall.jpg')
    try {
      coverStyle.value = 'audio'
      await flushPromises()
      expect(shown('[data-work-key="both"]')).toContain('square.jpg')
      expect(shown('[data-work-key="both"]')).not.toContain('tall.jpg')
      await wrapper.get('[data-work-key="both"] button.group').trigger('click')
      await flushPromises()
      expect(shown('[data-testid="sheet"]')).toContain('square.jpg')
    } finally {
      coverStyle.value = 'auto'
    }
  })

  it('requests from the cover in the default formats and takes the book off the list', async () => {
    const wrapper = await open()
    mocks.getNewReleases.mockResolvedValue(overview([out, twin]))
    await wrapper.get('[data-work-key="next"] button[aria-label="Request Next"]').trigger('click')
    await flushPromises()
    expect(mocks.requestNewRelease).toHaveBeenCalledWith(2, undefined)
    expect(titles(wrapper)).toEqual(['out', 'twin'])
  })

  it('takes a requested book off even when the list cannot be read again', async () => {
    const wrapper = await open()
    mocks.getNewReleases.mockRejectedValue(new Error('offline'))
    await wrapper.get('[data-work-key="next"] button[aria-label="Request Next"]').trigger('click')
    await flushPromises()
    expect(titles(wrapper)).toEqual(['out', 'twin'])
  })

  it('hides from the cover, and shows the book again on Undo', async () => {
    const wrapper = await open()
    await wrapper.get('button[aria-label="Not interested in Next"]').trigger('click')
    await flushPromises()
    expect(mocks.setNewReleaseHidden).toHaveBeenCalledWith(2, true)
    expect(titles(wrapper)).toEqual(['out', 'twin'])
    toast.mock.calls[0]![1]!.action!.onClick()
    await flushPromises()
    expect(mocks.setNewReleaseHidden).toHaveBeenLastCalledWith(2, false)
    expect(titles(wrapper)).toEqual(['out', 'next', 'twin'])
  })

  it('opens the card with the whole summary, both dates and why the book is listed', async () => {
    const wrapper = await open()
    await wrapper.get('[data-work-key="next"] button.group').trigger('click')
    await flushPromises()
    const sheet = wrapper.get('[data-testid="sheet"]')
    expect(sheet.get('[data-testid="discover-sheet-summary"]').text()).toBe('The whole summary')
    expect(sheet.get('[data-testid="discover-sheet-series"]').text()).toBe('The Saga #4')
    expect(sheet.get('[data-testid="discover-sheet-facts"]').text()).toMatch(/Mar 9.*Mar 16.*10h/s)
    expect(sheet.text()).toContain('Sam Reader')
    expect(sheet.text()).toContain('You follow Jane Writer')

    await sheet.get('button[aria-label="Unfollow author: Jane Writer"]').trigger('click')
    await flushPromises()
    expect(mocks.unfollowForReleases).toHaveBeenCalledWith(2)
    expect(wrapper.find('[data-testid="sheet"]').exists()).toBe(false)
    expect(titles(wrapper)).toEqual([])
    toast.mock.calls[0]![1]!.action!.onClick()
    await flushPromises()
    expect(mocks.followForReleases).toHaveBeenCalledWith({ kind: 'author', name: 'Jane Writer', authorId: 7 })
  })

  it('still opens the card when the summary cannot be loaded', async () => {
    mocks.getNewReleaseDetails.mockRejectedValue(new Error('offline'))
    const wrapper = await open()
    await wrapper.get('[data-work-key="next"] button.group').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="sheet"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sheet"] [role="status"]').exists()).toBe(false)
  })

  it('lists every book by date with a date for each format, and says which are out', async () => {
    const wrapper = await open()
    await wrapper.get('[data-testid="coming-soon-list"]').trigger('click')
    expect(localStorage.getItem('bookorbit.newReleases.view')).toBe('list')
    expect(titles(wrapper)).toEqual(['out', 'next', 'twin'])
    const dates = (key: string) =>
      ['ebook', 'audiobook'].map((kind) => wrapper.get(`[data-work-key="${key}"] [data-testid="coming-soon-${kind}-date"]`).text())
    expect(dates('out')).toEqual(['Ebook, Out now', ''])
    expect(dates('next')).toEqual(['Ebook, Mar 9', 'Audiobook, Mar 16'])
    const lines = (key: string) =>
      wrapper
        .findAll(`[data-work-key="${key}"] [data-testid="coming-soon-row-line"]`)
        .map((line) => [line.text(), line.findAll('[role="img"]').map((icon) => icon.attributes('aria-label'))])
    expect(lines('next')).toEqual([
      ['Mar 9', ['Ebook']],
      ['Mar 16', ['Audiobook']],
    ])
    expect(lines('twin')).toEqual([['Mar 9', ['Ebook', 'Audiobook']]])
  })

  it('opens, hides and requests from a row of the list', async () => {
    localStorage.setItem('bookorbit.newReleases.view', 'list')
    const wrapper = await open()
    await wrapper.get('[data-work-key="next"] [data-testid="coming-soon-row-open"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="sheet"]').text()).toContain('The whole summary')
    await wrapper.get('[data-work-key="out"] button[aria-label="Not interested in Out"]').trigger('click')
    await flushPromises()
    expect(mocks.setNewReleaseHidden).toHaveBeenCalledWith(1, true)
    mocks.getNewReleases.mockResolvedValue(overview([twin]))
    await wrapper.get('[data-work-key="next"] [data-testid="coming-soon-row-request"]').trigger('click')
    await flushPromises()
    expect(mocks.requestNewRelease).toHaveBeenCalledWith(2, undefined)
    expect(titles(wrapper)).toEqual(['twin'])
  })

  it('shows the picked calendar day as covers or a list, and remembers which', async () => {
    const wrapper = await open()
    await wrapper.get('[data-testid="coming-soon-calendar"]').trigger('click')
    expect(localStorage.getItem('bookorbit.newReleases.view')).toBe('calendar')
    expect(wrapper.find('[data-testid="calendar-day-list"]').exists()).toBe(false)
    await wrapper.get('[data-day="2027-03-16"]').trigger('click')
    const chips = wrapper.findAll('[data-work-key="next"] [data-testid="discover-card-date"]')
    expect(chips.map((chip) => chip.find('[aria-hidden="true"]:not(svg)').exists())).toEqual([true, false])
    expect(chips[0]!.text()).toContain('Mar 9')
    await wrapper.get('[data-testid="calendar-day-list"]').trigger('click')
    expect(localStorage.getItem('bookorbit.newReleases.dayView')).toBe('list')
    expect(localStorage.getItem('bookorbit.newReleases.view')).toBe('calendar')
    await wrapper.get('[data-work-key="next"] [data-testid="coming-soon-row-open"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="sheet"]').text()).toContain('The whole summary')
  })

  it('leads to Following when nobody is followed, and warns when no book site is on', async () => {
    mocks.getNewReleases.mockResolvedValue(
      overview([], { followCounts: { author: 0, series: 0 }, sources: { hardcover: false, audible: false, google: false } }),
    )
    const wrapper = await open()
    expect(wrapper.find('[data-testid="coming-soon-no-sources"]').exists()).toBe(true)
    await wrapper.get('[data-testid="coming-soon-empty"] button').trigger('click')
    expect(wrapper.emitted('follow')).toHaveLength(1)
  })
})
