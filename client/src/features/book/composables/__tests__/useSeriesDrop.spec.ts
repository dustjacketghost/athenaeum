import { effectScope, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserBookStatus } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({
  api: vi.fn<(...args: unknown[]) => Promise<Response>>(),
  toast: Object.assign(vi.fn<(message: string, options: { action: { onClick: () => void } }) => void>(), {
    error: vi.fn<(...args: unknown[]) => void>(),
  }),
}))

vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('vue-sonner', () => ({ toast: mocks.toast }))

import { dropRestOfSeries, useSeriesDropSync } from '../useSeriesDrop'
import { useBookStatus } from '../useBookStatus'

type Card = { id: number; readStatus: UserBookStatus | null }

const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response
const undoAction = () => mocks.toast.mock.calls[0]![1].action.onClick

describe('useSeriesDrop', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('says what was marked, updates the page and takes it back', async () => {
    const books = ref<Card[]>([
      { id: 1, readStatus: null },
      { id: 2, readStatus: null },
    ])
    const scope = effectScope()
    scope.run(() => useSeriesDropSync(books))

    mocks.api.mockResolvedValueOnce(answer({ seriesName: 'The Saga', markedBookIds: [2, 3], unfollowed: false }))
    await dropRestOfSeries(1)
    expect(mocks.api).toHaveBeenCalledWith('/api/v1/books/1/series-drop', { method: 'POST' })
    expect(mocks.toast.mock.calls[0]![0]).toBe('2 later books in The Saga marked Not Interested')
    expect(books.value.map((book) => book.readStatus?.status)).toEqual([undefined, 'not_interested'])

    mocks.api.mockResolvedValueOnce(answer({ restored: [{ bookId: 2, status: 'want_to_read' }] }))
    undoAction()()
    await vi.waitFor(() => expect(books.value[1]!.readStatus?.status).toBe('want_to_read'))
    expect(mocks.api).toHaveBeenLastCalledWith('/api/v1/books/1/series-drop', { method: 'DELETE' })

    scope.stop()
    mocks.api.mockResolvedValueOnce(answer({ seriesName: 'The Saga', markedBookIds: [2], unfollowed: true }))
    await dropRestOfSeries(1)
    expect(books.value[1]!.readStatus?.status).toBe('want_to_read')
    expect(mocks.toast.mock.calls[1]![0]).toBe('1 later book in The Saga marked Not Interested, series unfollowed')
  })

  it('keeps a status picked while the server was answering', async () => {
    const books = ref<Card[]>([{ id: 2, readStatus: null }])
    const scope = effectScope()
    scope.run(() => useSeriesDropSync(books))
    mocks.api.mockImplementationOnce(async () => {
      books.value = [{ id: 2, readStatus: { status: 'reading' } as UserBookStatus }]
      return answer({ seriesName: 'The Saga', markedBookIds: [2], unfollowed: false })
    })
    await dropRestOfSeries(1)
    expect(books.value[0]!.readStatus?.status).toBe('reading')
    scope.stop()
  })

  it('shows the later books as before when the book leaves Abandoned', async () => {
    const books = ref<Card[]>([{ id: 2, readStatus: null }])
    const scope = effectScope()
    scope.run(() => useSeriesDropSync(books))
    mocks.api.mockResolvedValueOnce(answer({ seriesName: 'The Saga', markedBookIds: [2], unfollowed: false }))
    await dropRestOfSeries(1)
    mocks.api.mockResolvedValueOnce(answer({ restored: [{ bookId: 2, status: 'unread' }] })).mockResolvedValueOnce(answer({ status: 'reading' }))
    await useBookStatus().setStatus(1, 'reading')
    expect(mocks.api.mock.calls.slice(1).map(([url]) => url)).toEqual(['/api/v1/books/1/series-drop', '/api/v1/books/1/status'])
    expect(books.value[0]!.readStatus?.status).toBe('unread')
    scope.stop()
  })

  it('stays quiet when nothing changed or the server refused', async () => {
    mocks.api.mockResolvedValueOnce(answer({ seriesName: null, markedBookIds: [], unfollowed: false }))
    await dropRestOfSeries(1)
    mocks.api.mockResolvedValueOnce(answer({}, false))
    await dropRestOfSeries(1)
    mocks.api.mockRejectedValueOnce(new Error('offline'))
    await dropRestOfSeries(1)
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('offers a retry when the undo fails', async () => {
    mocks.api.mockResolvedValueOnce(answer({ seriesName: 'The Saga', markedBookIds: [], unfollowed: true }))
    await dropRestOfSeries(1)
    expect(mocks.toast.mock.calls[0]![0]).toBe('Unfollowed The Saga')
    mocks.api.mockResolvedValueOnce(answer({}, false))
    undoAction()()
    await vi.waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Could not undo', expect.anything()))
  })

  it('runs after a book is abandoned, and for no other status', async () => {
    mocks.api.mockResolvedValue(answer({ status: 'abandoned', markedBookIds: [], unfollowed: false }))
    const { setStatus } = useBookStatus()
    await setStatus(5, 'read')
    expect(mocks.api).toHaveBeenCalledTimes(1)
    await setStatus(5, 'abandoned')
    expect(mocks.api).toHaveBeenLastCalledWith('/api/v1/books/5/series-drop', { method: 'POST' })
  })
})
