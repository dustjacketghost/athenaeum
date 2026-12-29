import { describe, expect, it, vi, beforeEach } from 'vitest'
import { nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import type { StorygraphBookRating } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({ hasPermission: vi.fn<(permission: string) => boolean>() }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: mocks.hasPermission }),
}))

vi.mock('../../api/storygraph-ratings.api', () => ({
  fetchStorygraphBookRating: vi.fn<(bookId: number) => Promise<StorygraphBookRating>>(),
  refreshStorygraphBookRating: vi.fn<(bookId: number) => Promise<StorygraphBookRating>>(),
  linkStorygraphBookRating: vi.fn<(bookId: number, input: string) => Promise<StorygraphBookRating>>(),
}))

vi.mock('../../api/storygraph.api', () => ({ cancelStorygraphPendingLink: vi.fn<(bookId: number) => Promise<void>>() }))

import { cancelStorygraphPendingLink } from '../../api/storygraph.api'
import { fetchStorygraphBookRating, linkStorygraphBookRating, refreshStorygraphBookRating } from '../../api/storygraph-ratings.api'
import { useStorygraphBookRating } from '../useStorygraphBookRating'

const mockFetch = vi.mocked(fetchStorygraphBookRating)
const mockRefresh = vi.mocked(refreshStorygraphBookRating)
const mockLink = vi.mocked(linkStorygraphBookRating)

function rating(overrides: Partial<StorygraphBookRating> = {}): StorygraphBookRating {
  return {
    bookId: 1,
    available: true,
    storygraphBookId: 'abc-123',
    rating: 4.12,
    outcome: 'rated',
    checkedAt: '2026-12-22T10:00:00.000Z',
    pendingLink: null,
    ...overrides,
  }
}

describe('useStorygraphBookRating', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockReturnValue(true)
  })

  it('loads the rating and builds the StoryGraph link', async () => {
    mockFetch.mockResolvedValue(rating())
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()

    expect(book.visible.value).toBe(true)
    expect(book.label.value).toBe('4.12')
    expect(book.storygraphUrl.value).toBe('https://app.thestorygraph.com/books/abc-123')
  })

  it.each([
    ['rated', 'Locked'],
    ['unrated', 'No rating yet'],
    ['no_match', 'Not found'],
    ['failed', 'Could not check'],
    [null, 'Not checked yet'],
  ] as const)('labels a %s check as "%s"', async (outcome, label) => {
    mockFetch.mockResolvedValue(rating({ rating: null, outcome, storygraphBookId: null }))
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()

    expect(book.label.value).toBe(label)
    expect(book.storygraphUrl.value).toBeNull()
  })

  it('stays hidden without the StoryGraph permission', async () => {
    mocks.hasPermission.mockReturnValue(false)
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()

    expect(mockFetch).not.toHaveBeenCalled()
    expect(book.visible.value).toBe(false)
  })

  it('tells the page to reload only when a refresh changes the rating', async () => {
    mockFetch.mockResolvedValue(rating())
    const onChanged = vi.fn<() => void>()
    const book = useStorygraphBookRating(ref(1), onChanged)
    await flushPromises()

    mockRefresh.mockResolvedValueOnce(rating())
    await book.refresh()
    expect(onChanged).not.toHaveBeenCalled()

    mockRefresh.mockResolvedValueOnce(rating({ rating: 3.9 }))
    await book.refresh()
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(book.label.value).toBe('3.90')
  })

  it('shows the server message when linking fails', async () => {
    mockFetch.mockResolvedValue(rating({ rating: null, outcome: 'no_match', storygraphBookId: null }))
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()

    mockLink.mockRejectedValueOnce(new Error('StoryGraph signed you out. Paste fresh cookies in Settings.'))
    const ok = await book.link('https://app.thestorygraph.com/books/x')

    expect(ok).toBe(false)
    expect(mockLink).toHaveBeenCalledWith(1, 'https://app.thestorygraph.com/books/x')
    expect(book.error.value).toBe('StoryGraph signed you out. Paste fresh cookies in Settings.')
  })

  it('keeps the rating there was and says a new link is waiting, until it is forgotten', async () => {
    mockFetch.mockResolvedValue(rating())
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()

    const pendingLink = { storygraphBookId: 'new-one', status: 'waiting' as const, savedAt: '2026-12-29T12:00:00.000Z' }
    mockLink.mockResolvedValueOnce(rating({ pendingLink }))
    expect(await book.link('new-one')).toBe(true)
    expect(book.label.value).toBe('4.12')
    expect(book.waiting.value).toBe(true)
    expect(book.error.value).toBe('New link saved, waiting for StoryGraph to answer')

    await book.cancelLink()
    expect(cancelStorygraphPendingLink).toHaveBeenCalledWith(1)
    expect(book.waiting.value).toBe(false)
    expect(book.error.value).toBeNull()
  })

  it('says when StoryGraph has no book at the new link', async () => {
    mockFetch.mockResolvedValue(rating({ pendingLink: { storygraphBookId: 'x', status: 'not_found', savedAt: '2026-12-29T12:00:00.000Z' } }))
    const book = useStorygraphBookRating(ref(1), vi.fn<() => void>())
    await flushPromises()
    expect(book.waiting.value).toBe(false)
    expect(book.error.value).toBe('StoryGraph has no book at the new link')
  })

  it('ignores a slow answer for a book the page has moved away from', async () => {
    let resolveFirst!: (value: StorygraphBookRating) => void
    mockFetch.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
    mockFetch.mockResolvedValueOnce(rating({ bookId: 2, rating: 3.5 }))
    const bookId = ref(1)
    const book = useStorygraphBookRating(bookId, vi.fn<() => void>())

    bookId.value = 2
    await nextTick()
    await flushPromises()
    resolveFirst(rating({ bookId: 1, rating: 4.8 }))
    await flushPromises()

    expect(book.label.value).toBe('3.50')
  })
})
