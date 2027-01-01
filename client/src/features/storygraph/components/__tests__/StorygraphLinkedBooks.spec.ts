import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { h, KeepAlive, ref } from 'vue'
import type { StorygraphActiveSyncStatus, StorygraphLinkedBook, StorygraphLinkResult } from '@bookorbit/types'
import StorygraphLinkedBooks from '../StorygraphLinkedBooks.vue'

const lastRunSummary = ref<StorygraphActiveSyncStatus | null>(null)

const mocks = vi.hoisted(() => ({
  fetchStorygraphLinkedBooks: vi.fn<() => Promise<StorygraphLinkedBook[]>>(),
  fetchStorygraphEditions: vi.fn<(bookId: number) => Promise<unknown[]>>(),
  linkStorygraphBook: vi.fn<(bookId: number, input: string) => Promise<StorygraphLinkResult>>(),
  rematchStorygraphBook: vi.fn<(bookId: number) => Promise<{ result: string }>>(),
  cancelStorygraphPendingLink: vi.fn<(bookId: number) => Promise<void>>(),
  setStorygraphEdition: vi.fn<(bookId: number, editionId: string) => Promise<{ success: boolean }>>(),
}))

const toastSuccess = vi.hoisted(() => vi.fn<(message: string) => void>())
const toastInfo = vi.hoisted(() => vi.fn<(message: string) => void>())
const toastError = vi.hoisted(() => vi.fn<(message: string) => void>())

vi.mock('../../api/storygraph.api', () => mocks)

const counts = vi.hoisted(() => ({ review: 1, linked: 1 }))
const links = vi.hoisted(() => ({
  fetchStorygraphLinks: vi.fn<(view: string, search: string, page: number) => Promise<unknown>>(),
  confirmStorygraphLink: vi.fn<(bookId: number, storygraphBookId: string) => Promise<boolean>>(),
}))
vi.mock('../../api/storygraph-links.api', () => links)

const refreshRating = vi.hoisted(() => vi.fn<(bookId: number) => Promise<unknown>>())
vi.mock('../../api/storygraph-ratings.api', () => ({ refreshStorygraphBookRating: refreshRating }))

vi.mock('../../composables/useStorygraphSync', () => ({
  useStorygraphSync: () => ({ lastRunSummary }),
}))

vi.mock('vue-sonner', () => ({
  toast: {
    success: toastSuccess,
    error: toastError,
    info: toastInfo,
  },
}))

function makeBook(overrides: Partial<StorygraphLinkedBook> = {}): StorygraphLinkedBook {
  return {
    bookId: 12,
    title: 'A Parade of Horribles',
    author: 'Matt Dinniman',
    storygraphBookId: 'sg-1',
    matchMethod: 'cached',
    matchError: null,
    pendingLink: null,
    ...overrides,
  } as StorygraphLinkedBook
}

function openRow(wrapper: VueWrapper) {
  return wrapper.find('.divide-y button').trigger('click')
}

describe('StorygraphLinkedBooks', () => {
  let wrappers: Array<{ unmount: () => void }> = []

  function mountList() {
    const wrapper = mount(StorygraphLinkedBooks)
    wrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    lastRunSummary.value = null
    Object.assign(counts, { review: 1, linked: 1 })
    links.fetchStorygraphLinks.mockImplementation(async (_view, _search, page) => ({
      items: await mocks.fetchStorygraphLinkedBooks(),
      page,
      pageSize: 25,
      counts: { ...counts },
    }))
    refreshRating.mockResolvedValue({})
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([makeBook()])
  })

  afterEach(() => {
    for (const wrapper of wrappers) wrapper.unmount()
    wrappers = []
    vi.restoreAllMocks()
  })

  it('renders the linked books returned by the API', async () => {
    const wrapper = mountList()
    await flushPromises()

    expect(wrapper.text()).toContain('A Parade of Horribles')
    expect(wrapper.text()).toContain('Linked (Cached)')
  })

  it.each([
    ['isbn', 'Linked (ISBN)'],
    ['title', 'Best guess'],
    ['manual', 'Linked (Manual)'],
  ])('presents the %s match method with proper casing', async (matchMethod, expected) => {
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([makeBook({ matchMethod: matchMethod as StorygraphLinkedBook['matchMethod'] })])
    const wrapper = mountList()
    await flushPromises()

    expect(wrapper.text()).toContain(expected)
  })

  it('labels the manual-link field for a StoryGraph URL or book ID', async () => {
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([makeBook({ storygraphBookId: null, matchMethod: null })])
    const wrapper = mountList()
    await flushPromises()

    await openRow(wrapper)

    expect(wrapper.find('input[type="text"]').attributes('placeholder')).toBe('Paste a StoryGraph URL or book ID')
  })

  it('says when nothing needs a look, and hides the search of an empty list', async () => {
    Object.assign(counts, { review: 0, linked: 0 })
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([])
    const wrapper = mountList()
    await flushPromises()

    expect(wrapper.text()).toContain('Nothing needs a look')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
  })

  it('switches to the linked books and starts them on their first page', async () => {
    Object.assign(counts, { review: 60, linked: 4136 })
    const wrapper = mountList()
    await flushPromises()
    expect(links.fetchStorygraphLinks).toHaveBeenLastCalledWith('review', '', 1)
    expect(wrapper.text()).toContain('1-25 of 60')

    await wrapper.find('button[aria-label="Next page"]').trigger('click')
    await flushPromises()
    expect(links.fetchStorygraphLinks).toHaveBeenLastCalledWith('review', '', 2)
    expect(wrapper.emitted('paged')).toHaveLength(1)

    const linkedTab = wrapper.findAll('[role="tab"]')[1]!
    expect(linkedTab.text()).toContain('4,136')
    await linkedTab.trigger('click')
    await flushPromises()
    expect(links.fetchStorygraphLinks).toHaveBeenLastCalledWith('linked', '', 1)
    expect(linkedTab.attributes('aria-selected')).toBe('true')
  })

  it('shows the books when the tab is changed before the first answer', async () => {
    const answers: Array<() => void> = []
    links.fetchStorygraphLinks.mockImplementation(
      (_view, _search, page) =>
        new Promise((resolve) => answers.push(() => resolve({ items: [makeBook()], page, pageSize: 25, counts: { ...counts } }))),
    )
    const wrapper = mountList()
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    for (const answer of answers) answer()
    await flushPromises()

    expect(wrapper.text()).not.toContain('Loading books')
    expect(wrapper.text()).toContain('A Parade of Horribles')
  })

  it('searches once typing pauses', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mountList()
      await flushPromises()
      mocks.fetchStorygraphLinkedBooks.mockResolvedValue([])
      const box = wrapper.find('input[type="search"]')
      await box.setValue('par')
      await box.setValue('parade ')
      expect(links.fetchStorygraphLinks).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(300)
      expect(links.fetchStorygraphLinks).toHaveBeenCalledTimes(2)
      expect(links.fetchStorygraphLinks).toHaveBeenLastCalledWith('review', 'parade', 1)
      expect(wrapper.text()).toContain('No matches')
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    [true, toastSuccess, 'Linked'],
    [false, toastInfo, 'This link has changed'],
  ])('confirms a guess: %s', async (confirmed, toastSpy, message) => {
    mocks.fetchStorygraphLinkedBooks.mockResolvedValueOnce([makeBook({ matchMethod: 'title' })])
    links.confirmStorygraphLink.mockResolvedValue(confirmed)
    const wrapper = mountList()
    await flushPromises()
    await openRow(wrapper)
    expect(wrapper.find('a[href="https://app.thestorygraph.com/books/sg-1"]').text()).toBe('Open on StoryGraph')
    expect(wrapper.text()).not.toContain('Try auto-match')

    await wrapper
      .findAll('button')
      .find((b) => b.text().trim() === 'This is right')!
      .trigger('click')
    await flushPromises()
    expect(links.confirmStorygraphLink).toHaveBeenCalledWith(12, 'sg-1')
    expect(toastSpy).toHaveBeenCalledWith(message)
    expect(links.fetchStorygraphLinks).toHaveBeenCalledTimes(2)
  })

  it('shows a retryable error state instead of an unhandled rejection when loading fails', async () => {
    mocks.fetchStorygraphLinkedBooks.mockRejectedValueOnce(new Error('network down'))
    const wrapper = mountList()
    await flushPromises()

    expect(wrapper.text()).toContain('Failed to load books.')

    mocks.fetchStorygraphLinkedBooks.mockResolvedValueOnce([makeBook()])
    const retry = wrapper.findAll('button').find((b) => b.text() === 'Retry')
    await retry!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('A Parade of Horribles')
  })

  it('shows distinguishing edition identifiers in the editions list', async () => {
    const wrapper = mountList()
    await flushPromises()

    mocks.fetchStorygraphEditions.mockResolvedValue([
      {
        id: 'sg-1',
        title: 'First Printing',
        format: 'Hardcover',
        pages: 478,
        isAudio: false,
        language: 'English',
        isbn: '9781234567890',
        publisher: 'Ace Books',
        publicationDate: '12 March 2024',
        coverUrl: 'https://cdn.thestorygraph.com/covers/sg-1.jpg',
      },
      {
        id: 'sg-9',
        title: 'Special Edition',
        format: 'Hardcover',
        pages: 478,
        isAudio: false,
        language: 'English',
        isbn: '9780987654321',
        publisher: null,
        publicationDate: null,
        coverUrl: null,
      },
    ])

    await openRow(wrapper)
    const viewEditions = wrapper.findAll('button').find((b) => b.text().includes('View editions'))
    await viewEditions!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('ISBN 9781234567890')
    expect(wrapper.text()).toContain('ISBN 9780987654321')
    expect(wrapper.text()).toContain('Ace Books')
    expect(wrapper.text()).toContain('12 March 2024')
    expect(wrapper.text()).toContain('First Printing')
    const editionLinks = wrapper.findAll('a[target="_blank"]').map((a) => a.attributes('href'))
    expect(editionLinks).toContain('https://app.thestorygraph.com/books/sg-9')
    const cover = wrapper.find('img[src="https://cdn.thestorygraph.com/covers/sg-1.jpg"]')
    expect(cover.exists()).toBe(true)
    // sg-1 is the currently linked edition (matches storygraphBookId in makeBook)
    const currentButton = wrapper.findAll('button').find((b) => b.text().trim() === 'Current')
    expect(currentButton).toBeDefined()
  })

  it('reloads the list when a sync run completes', async () => {
    const wrapper = mountList()
    await flushPromises()
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([makeBook({ storygraphBookId: 'sg-new', matchMethod: 'isbn' })])
    lastRunSummary.value = {
      runId: 2,
      status: 'completed',
      syncedBooks: 2,
      skippedBooks: 0,
      failedBooks: 0,
      processedBooks: 2,
      totalBooks: 2,
    }
    await flushPromises()

    expect(mocks.fetchStorygraphLinkedBooks).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Linked (ISBN)')
    // Silent refresh: the list stays rendered instead of flashing the loading spinner.
    expect(wrapper.text()).not.toContain('Loading books...')
  })

  it('tells a book StoryGraph does not have from one never looked up', async () => {
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([
      makeBook({ storygraphBookId: null, matchMethod: null, matchError: 'no_match' }),
      makeBook({ bookId: 13, storygraphBookId: null, matchMethod: null }),
    ])
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.text()).toContain('Not found')
    expect(wrapper.text()).toContain('Not linked yet')

    await openRow(wrapper)
    expect(wrapper.text()).toContain('Try auto-match')
  })

  it('shows an icon-only edition link instead of the raw edition id', async () => {
    const wrapper = mountList()
    await flushPromises()

    mocks.fetchStorygraphEditions.mockResolvedValue([
      {
        id: 'sg-1',
        title: 'First Printing',
        format: 'Hardcover',
        pages: 478,
        isAudio: false,
        language: 'English',
        isbn: '9781234567890',
        publisher: null,
        publicationDate: null,
        coverUrl: null,
      },
    ])

    await openRow(wrapper)
    const viewEditions = wrapper.findAll('button').find((b) => b.text().includes('View editions'))
    await viewEditions!.trigger('click')
    await flushPromises()

    const link = wrapper.find('a[href="https://app.thestorygraph.com/books/sg-1"]')
    expect(link.exists()).toBe(true)
    expect(link.text().trim()).toBe('')
    expect(link.attributes('aria-label')).toBe('Open on StoryGraph')
    expect(link.attributes('target')).toBe('_blank')
  })

  it('reads the list again when the kept page is opened again', async () => {
    const shown = ref(true)
    const wrapper = mount({ setup: () => () => h(KeepAlive, () => (shown.value ? h(StorygraphLinkedBooks) : h('p'))) })
    wrappers.push(wrapper)
    await flushPromises()
    expect(links.fetchStorygraphLinks).toHaveBeenCalledTimes(1)

    shown.value = false
    await flushPromises()
    shown.value = true
    await flushPromises()

    expect(links.fetchStorygraphLinks).toHaveBeenCalledTimes(2)
  })

  it('does not misattribute a reload failure to a successful link action', async () => {
    const wrapper = mountList()
    await flushPromises()

    await openRow(wrapper)
    const input = wrapper.find('input[type="text"]')
    await input.setValue('https://app.thestorygraph.com/books/sg-2')

    mocks.linkStorygraphBook.mockResolvedValue({ success: true, storygraphBookId: 'sg-2', title: 'Linked Title' })
    mocks.fetchStorygraphLinkedBooks.mockRejectedValueOnce(new Error('reload failed'))

    const linkButton = wrapper.findAll('button').find((b) => b.text().trim() === 'Link')
    await linkButton!.trigger('click')
    await flushPromises()

    expect(toastSuccess).toHaveBeenCalledWith('Linked: Linked Title')
    expect(toastError).not.toHaveBeenCalledWith('Failed to link StoryGraph book')
    expect(wrapper.text()).toContain('Failed to load books.')
  })

  async function linkWith(result: StorygraphLinkResult) {
    mocks.linkStorygraphBook.mockResolvedValue(result)
    const wrapper = mountList()
    await flushPromises()
    await openRow(wrapper)
    await wrapper.find('input[type="text"]').setValue('sg-2')
    await wrapper
      .findAll('button')
      .find((b) => b.text().trim() === 'Link')!
      .trigger('click')
    await flushPromises()
  }

  it.each([
    ['session_expired', 'StoryGraph signed you out. Paste fresh cookies in Settings.'],
    ['unavailable', 'StoryGraph is turning requests away right now. Try again later.'],
    ['not_connected', 'Connect StoryGraph first'],
    ['not_found', 'Could not find that StoryGraph book'],
  ] as const)('says why a link failed: %s', async (reason, message) => {
    await linkWith({ success: false, reason })
    expect(toastError).toHaveBeenCalledWith(message)
    expect(refreshRating).not.toHaveBeenCalled()
  })

  it.each([
    ['unavailable', 'Link saved, waiting for StoryGraph'],
    ['session_expired', 'Link saved. StoryGraph cookies expired.'],
  ] as const)('says a refused link was kept: %s', async (reason, message) => {
    await linkWith({ success: false, reason, saved: true })
    expect(toastInfo).toHaveBeenCalledWith(message)
    expect(toastError).not.toHaveBeenCalled()
    expect(mocks.fetchStorygraphLinkedBooks).toHaveBeenCalledTimes(2)
  })

  it('shows a waiting link in place of the current one, and forgets it on request', async () => {
    const pendingLink = { storygraphBookId: 'sg-9', status: 'waiting' as const, savedAt: '2026-12-29T12:00:00.000Z' }
    mocks.fetchStorygraphLinkedBooks.mockResolvedValueOnce([makeBook({ pendingLink })])
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.text()).toContain('Link waiting')

    await openRow(wrapper)
    expect(wrapper.find('a[href="https://app.thestorygraph.com/books/sg-9"]').text()).toBe('New link')
    await wrapper.find('button[aria-label="Forget this link"]').trigger('click')
    await flushPromises()

    expect(mocks.cancelStorygraphPendingLink).toHaveBeenCalledWith(12)
    expect(wrapper.text()).toContain('Linked (Cached)')
  })

  it('says when StoryGraph turned out to have no book at a saved link', async () => {
    const pendingLink = { storygraphBookId: 'sg-9', status: 'not_found' as const, savedAt: '2026-12-29T12:00:00.000Z' }
    mocks.fetchStorygraphLinkedBooks.mockResolvedValue([makeBook({ pendingLink })])
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.text()).toContain('Link not found')
  })

  it('reads the rating of the book just linked, and ignores a failure to', async () => {
    refreshRating.mockRejectedValue(new Error('ratings are off'))
    await linkWith({ success: true, storygraphBookId: 'sg-2', title: 'Linked Title' })
    expect(refreshRating).toHaveBeenCalledWith(12)
    expect(toastSuccess).toHaveBeenCalledWith('Linked: Linked Title')
    expect(toastError).not.toHaveBeenCalled()
  })

  it.each([
    ['matched', toastSuccess, 'Matched with StoryGraph'],
    ['unavailable', toastError, 'StoryGraph is turning requests away right now. Try again later.'],
  ] as const)('reports an auto-match with sync off: %s', async (result, toastSpy, message) => {
    mocks.rematchStorygraphBook.mockResolvedValue({ result })
    const wrapper = mountList()
    await flushPromises()
    await openRow(wrapper)
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Try auto-match'))!
      .trigger('click')
    await flushPromises()
    expect(toastSpy).toHaveBeenCalledWith(message)
  })

  it('holds Link back while an auto-match for the same book is still searching', async () => {
    let finish!: (value: { result: string }) => void
    mocks.rematchStorygraphBook.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const wrapper = mountList()
    await flushPromises()
    await openRow(wrapper)
    const button = (label: string) => wrapper.findAll('button').find((b) => b.text().trim() === label)!
    await button('Try auto-match').trigger('click')
    expect(button('Link').attributes('disabled')).toBeDefined()
    finish({ result: 'matched' })
    await flushPromises()
    expect(button('Link').attributes('disabled')).toBeUndefined()
  })
})
