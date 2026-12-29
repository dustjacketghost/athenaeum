import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { ReleaseFollow, SeriesBookItem, SeriesBooksRequestResult, SeriesBooksResult } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({
  allowed: true,
  getSeriesBooks: vi.fn<(series: SeriesTarget) => Promise<SeriesBooksResult>>(),
  requestSeriesBooks: vi.fn<(series: SeriesTarget, keys: string[]) => Promise<SeriesBooksRequestResult>>(),
  findReleaseFollow: vi.fn<() => Promise<ReleaseFollow | null>>(),
  followForReleases: vi.fn<(input: unknown) => Promise<ReleaseFollow>>(),
  setFollowAutoRequest: vi.fn<(id: number, autoRequest: boolean) => Promise<ReleaseFollow>>(),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => mocks.allowed }),
}))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>(), error: vi.fn<() => void>() } }))
vi.mock('../api/new-releases', () => ({
  getSeriesBooks: mocks.getSeriesBooks,
  requestSeriesBooks: mocks.requestSeriesBooks,
  findReleaseFollow: mocks.findReleaseFollow,
  followForReleases: mocks.followForReleases,
  setFollowAutoRequest: mocks.setFollowAutoRequest,
  unfollowForReleases: vi.fn<() => Promise<void>>(),
}))

import SeriesBooksDialog from '../components/SeriesBooksDialog.vue'
import { useSeriesBooks } from '../composables/useSeriesBooks'
import type { SeriesTarget } from '../lib/seriesOffer'

function book(overrides: Partial<SeriesBookItem>): SeriesBookItem {
  return {
    key: 'k',
    title: 'Book',
    authors: ['Jessica Cage'],
    seriesIndex: 1,
    coverUrl: null,
    releasedOn: '2025-01-10',
    comingOn: null,
    comingSoon: false,
    status: 'missing',
    missingFormats: ['ebook'],
    ownedBookId: null,
    requestId: null,
    ...overrides,
  }
}

const follow: ReleaseFollow = {
  id: 5,
  kind: 'series',
  name: 'Accidents Happen',
  authorHint: 'Jessica Cage',
  authorId: null,
  seriesId: 7,
  autoRequest: false,
  createdAt: '2026-12-28T00:00:00.000Z',
}

function seriesResult(books: SeriesBookItem[], overrides: Partial<SeriesBooksResult> = {}): SeriesBooksResult {
  return {
    seriesName: 'Accidents Happen',
    seriesId: 7,
    books,
    formats: ['ebook'],
    sources: { hardcover: true, audible: true, google: false },
    failedSources: [],
    follow: null,
    autoRequestsAllSeries: false,
    siteIds: { hardcoverIds: ['812'], audibleAsins: ['B0SERIES'] },
    ...overrides,
  }
}

const FULL = [
  book({ key: 'one', title: 'I Accidentally Hired a Shadow Walker', status: 'owned', missingFormats: [], ownedBookId: 11 }),
  book({ key: 'two', title: 'Book Two', seriesIndex: 2 }),
  book({ key: 'three', title: 'Book Three', seriesIndex: 3, releasedOn: null, comingOn: '2027-02-02', comingSoon: true }),
]

const TARGET: SeriesTarget = { name: 'Accidents Happen', author: 'Jessica Cage' }

function mountDialog() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/book/:bookId', name: 'book-detail', component: { template: '<div />' } },
      { path: '/requests/:id', name: 'book-request-detail', component: { template: '<div />' } },
    ],
  })
  return mount(SeriesBooksDialog, { attachTo: document.body, global: { plugins: [router] } })
}

function rows(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[data-testid="series-book"]')]
}

function button(testId: string): HTMLButtonElement | null {
  return document.body.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
}

describe('SeriesBooksDialog', () => {
  beforeEach(() => {
    mocks.allowed = true
    mocks.getSeriesBooks.mockReset().mockResolvedValue(seriesResult(FULL))
    mocks.findReleaseFollow.mockReset().mockResolvedValue(null)
    mocks.followForReleases.mockReset().mockResolvedValue({ ...follow, autoRequest: true })
    mocks.setFollowAutoRequest.mockReset().mockResolvedValue(follow)
    mocks.requestSeriesBooks.mockReset().mockResolvedValue({ requested: ['two', 'three'], failed: [] })
  })

  afterEach(() => {
    useSeriesBooks().close()
    document.body.innerHTML = ''
  })

  it('opens for a clicked series and lists each book with where it stands', async () => {
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    await flushPromises()

    expect(mocks.getSeriesBooks).toHaveBeenCalledWith(TARGET)
    expect(rows()).toHaveLength(3)
    expect(rows()[0]!.textContent).toContain('In library')
    expect(rows()[1]!.querySelector('[data-testid="series-book-request"]')).not.toBeNull()
    expect(rows()[2]!.querySelector('[data-testid="series-book-coming-soon"]')).not.toBeNull()
    expect(rows()[2]!.querySelector('[data-testid="series-book-request"]')).not.toBeNull()
    wrapper.unmount()
  })

  it('requests one book, then every missing book, coming soon ones included', async () => {
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    await flushPromises()

    rows()[1]!.querySelector<HTMLButtonElement>('[data-testid="series-book-request"]')!.click()
    await flushPromises()
    expect(mocks.requestSeriesBooks).toHaveBeenLastCalledWith(TARGET, ['two'])

    document.body.querySelector<HTMLButtonElement>('[data-testid="series-books-request-all"]')!.click()
    await flushPromises()
    expect(mocks.requestSeriesBooks).toHaveBeenLastCalledWith(TARGET, ['two', 'three'])
    wrapper.unmount()
  })

  it('after a request, opens only when some book of the series is still missing', async () => {
    const wrapper = mountDialog()
    mocks.getSeriesBooks.mockResolvedValue(seriesResult([FULL[0]!], { follow }))
    await useSeriesBooks().offerSeries({ name: 'Accidents Happen' })
    await flushPromises()
    expect(useSeriesBooks().open.value).toBe(false)

    mocks.getSeriesBooks.mockResolvedValue(seriesResult(FULL))
    await useSeriesBooks().offerSeries({ name: 'Accidents Happen' })
    await flushPromises()
    expect(useSeriesBooks().open.value).toBe(true)
    expect(document.body.textContent).toContain('More books in Accidents Happen')
    wrapper.unmount()
  })

  it('offers the books before the requested one on their own button', async () => {
    const wrapper = mountDialog()
    mocks.getSeriesBooks.mockResolvedValue(
      seriesResult([
        book({ key: 'prequel', title: 'Prequel', seriesIndex: 0.5 }),
        book({ key: 'one', title: 'One', status: 'owned', missingFormats: [], ownedBookId: 11 }),
        book({ key: 'two', title: 'Two', seriesIndex: 2 }),
        book({ key: 'three', title: 'Three', seriesIndex: 3, status: 'requested', missingFormats: [], requestId: 4 }),
        book({ key: 'four', title: 'Four', seriesIndex: 4 }),
      ]),
    )
    const target: SeriesTarget = { ...TARGET, title: 'Three', hardcoverIds: ['three-slug'] }
    await useSeriesBooks().offerSeries(target)
    await flushPromises()

    expect(button('series-books-request-earlier')!.textContent).toContain('Request earlier books (2)')
    expect(button('series-books-request-all')!.textContent).toContain('Request all missing (3)')
    button('series-books-request-earlier')!.click()
    await flushPromises()
    expect(mocks.requestSeriesBooks).toHaveBeenLastCalledWith(target, ['prequel', 'two'])
    wrapper.unmount()
  })

  it('shows one button when only earlier books are missing', async () => {
    const wrapper = mountDialog()
    mocks.getSeriesBooks.mockResolvedValue(
      seriesResult([book({ key: 'one', title: 'One' }), book({ key: 'two', title: 'Two', seriesIndex: 2, status: 'requested', requestId: 4 })]),
    )
    await useSeriesBooks().offerSeries({ ...TARGET, title: 'Two' })
    await flushPromises()
    expect(button('series-books-request-earlier')).not.toBeNull()
    expect(button('series-books-request-all')).toBeNull()
    wrapper.unmount()
  })

  it('for the first book, offers the rest, or only the follow when there is no rest yet', async () => {
    const wrapper = mountDialog()
    const first = book({ key: 'one', title: 'One', status: 'requested', missingFormats: [], requestId: 4 })
    mocks.getSeriesBooks.mockResolvedValue(seriesResult([first, book({ key: 'two', title: 'Two', seriesIndex: 2 })]))
    await useSeriesBooks().offerSeries({ ...TARGET, title: 'One' })
    await flushPromises()
    expect(button('series-books-request-earlier')).toBeNull()
    expect(button('series-books-request-all')!.textContent).toContain('Request the rest (1)')
    useSeriesBooks().close()

    mocks.getSeriesBooks.mockResolvedValue(seriesResult([first]))
    await useSeriesBooks().offerSeries({ ...TARGET, title: 'One' })
    await flushPromises()
    expect(useSeriesBooks().open.value).toBe(true)
    expect(button('follow-releases')).not.toBeNull()
    wrapper.unmount()
  })

  it('can pass over later books that are missing', async () => {
    const wrapper = mountDialog()
    await useSeriesBooks().offerSeries({ ...TARGET, title: 'Book Two' }, { onlyEarlier: true })
    expect(useSeriesBooks().open.value).toBe(false)
    wrapper.unmount()
  })

  it('switching auto-request on follows the series with the ids the sites know it by', async () => {
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    await flushPromises()

    button('series-auto-request')!.click()
    await flushPromises()
    expect(mocks.followForReleases).toHaveBeenCalledWith({
      kind: 'series',
      name: 'Accidents Happen',
      author: 'Jessica Cage',
      seriesId: 7,
      hardcoverIds: ['812'],
      audibleAsins: ['B0SERIES'],
      autoRequest: true,
    })
    expect(button('series-auto-request')!.getAttribute('aria-checked')).toBe('true')
    expect(button('follow-releases')!.getAttribute('aria-pressed')).toBe('true')

    button('series-auto-request')!.click()
    await flushPromises()
    expect(mocks.setFollowAutoRequest).toHaveBeenCalledWith(5, false)
    expect(button('series-auto-request')!.getAttribute('aria-checked')).toBe('false')
    expect(button('follow-releases')!.getAttribute('aria-pressed')).toBe('true')
    wrapper.unmount()
  })

  it('locks the switch on when the setting already requests every followed series', async () => {
    mocks.findReleaseFollow.mockResolvedValue(follow)
    mocks.getSeriesBooks.mockResolvedValue(seriesResult(FULL, { follow, autoRequestsAllSeries: true }))
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    await flushPromises()
    expect(button('series-auto-request')!.getAttribute('aria-checked')).toBe('true')
    expect(button('series-auto-request')!.disabled).toBe(true)
    wrapper.unmount()
  })

  it('a request finishing after another series was opened leaves that one alone', async () => {
    const target = { name: 'Accidents Happen', author: 'Jessica Cage' }
    let finish: (result: SeriesBooksRequestResult) => void = () => {}
    mocks.requestSeriesBooks.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    mocks.getSeriesBooks.mockResolvedValue(seriesResult([book({})]))
    const series = useSeriesBooks()
    series.showSeries({ ...target, audibleAsins: ['B0A'] })
    await flushPromises()
    const pending = series.requestOne('k')
    series.close()
    series.showSeries({ ...target, audibleAsins: ['B0B'] })
    await flushPromises()
    mocks.getSeriesBooks.mockClear()
    finish({ requested: ['k'], failed: [] })
    await pending
    expect(mocks.getSeriesBooks).not.toHaveBeenCalled()
    series.close()
  })

  it('sits above the request drawer it is opened from', async () => {
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    await flushPromises()

    const content = document.body.querySelector<HTMLElement>('[data-testid="series-books-dialog"]')
    const overlay = document.body.querySelector<HTMLElement>('.fixed.inset-0')
    expect(content?.className).toContain('z-[70]')
    expect(overlay?.className).toContain('z-[70]')
    wrapper.unmount()
  })

  it('closes when the browser goes back', async () => {
    const wrapper = mountDialog()
    useSeriesBooks().showSeries(TARGET)
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useSeriesBooks().open.value).toBe(false)
    wrapper.unmount()
  })

  it('does nothing without New Releases access', async () => {
    mocks.allowed = false
    const wrapper = mountDialog()
    useSeriesBooks().showSeries({ name: 'Accidents Happen' })
    await useSeriesBooks().offerSeries({ name: 'Accidents Happen' })
    expect(mocks.getSeriesBooks).not.toHaveBeenCalled()
    expect(useSeriesBooks().open.value).toBe(false)
    wrapper.unmount()
  })
})
