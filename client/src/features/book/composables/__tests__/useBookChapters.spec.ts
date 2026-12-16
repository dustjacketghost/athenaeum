import { defineComponent, h, ref, nextTick } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BookChaptersState, BookChapterJobState } from '@bookorbit/types'
import { apiJson } from '@/lib/api-json'
import { useBookChapters } from '../useBookChapters'

vi.mock('@/lib/api-json', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-json')>()),
  apiJson: vi.fn<typeof apiJson>(),
  errorMessage: () => 'Operation failed',
  jsonBody: (method: string, body: unknown) => ({ method, body: JSON.stringify(body) }),
}))

const loaded = { revision: 'a'.repeat(64), chapters: [{ title: 'First', startMs: 0 }] } as BookChaptersState
const job = { id: 'job-id', kind: 'read', status: 'failed', filesWritten: 0, filesTotal: 0 } as BookChapterJobState
const wrappers: ReturnType<typeof mount>[] = []
function setup() {
  const bookId = ref(1)
  let store!: ReturnType<typeof useBookChapters>
  wrappers.push(
    mount(
      defineComponent({
        setup() {
          store = useBookChapters(bookId)
          return () => h('div')
        },
      }),
    ),
  )
  return { store, bookId }
}

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('useBookChapters asynchronous operations', () => {
  it('does not let a stale load clear a newer request or publish the previous book', async () => {
    let release!: (value: BookChaptersState) => void
    vi.mocked(apiJson)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve
          }),
      )
      .mockResolvedValueOnce(loaded)
    const { store, bookId } = setup()
    const old = store.load()
    bookId.value = 2
    await nextTick()
    const current = store.load()
    release({ ...loaded, revision: 'old' })
    await Promise.all([old, current])
    expect(store.state.value?.revision).toBe(loaded.revision)
    expect(store.loading.value).toBe(false)
  })

  it('recovers an in-progress operation after refresh and polls its durable id', async () => {
    vi.useFakeTimers()
    const result = { chapters: [{ title: 'Read from disk', startMs: 0 }] }
    vi.mocked(apiJson)
      .mockResolvedValueOnce(loaded)
      .mockResolvedValueOnce({ ...job, status: 'processing' })
      .mockResolvedValueOnce({ ...job, status: 'success', result })
    const { store } = setup()
    await store.load({ operations: true })
    await flushPromises()
    expect(store.operation.value?.status).toBe('processing')
    await vi.advanceTimersByTimeAsync(1000)
    expect(apiJson).toHaveBeenLastCalledWith(
      '/api/v1/books/1/chapters/jobs/job-id',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
      'book.detail.chapters.errors.operation',
    )
    expect(store.operation.value?.result).toEqual(result)
  })

  it('returns the embedded read result when retrying a failed operation', async () => {
    const result = { chapters: [{ title: 'Retried read', startMs: 0 }] }
    vi.mocked(apiJson)
      .mockResolvedValueOnce(loaded)
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce({ ...job, status: 'success', result })
    const { store } = setup()
    await store.load({ operations: true })
    await flushPromises()
    expect(await store.retryOperation()).toEqual(result)
    expect(store.state.value).toEqual(loaded)
  })

  it('discards a start response after navigation before updating the new book', async () => {
    let release!: (value: BookChapterJobState) => void
    vi.mocked(apiJson)
      .mockResolvedValueOnce(loaded)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve
          }),
      )
    const { store, bookId } = setup()
    await store.load()
    const read = store.readEmbedded()
    bookId.value = 2
    await nextTick()
    release({ ...job, status: 'success', result: { chapters: [] } })
    await expect(read).rejects.toMatchObject({ name: 'AbortError' })
    expect(store.operation.value).toBeNull()
  })

  it('protects the list in place and keeps the revision the draft was built on', async () => {
    vi.mocked(apiJson)
      .mockResolvedValueOnce({ ...loaded, locked: false })
      .mockResolvedValueOnce({ locked: true })
    const { store } = setup()
    await store.load()

    await store.setProtection(true)

    expect(vi.mocked(apiJson).mock.calls[1]?.[0]).toBe('/api/v1/books/1/chapters/protection')
    expect(vi.mocked(apiJson).mock.calls[1]?.[1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ locked: true }) })
    expect(store.state.value?.locked).toBe(true)
    expect(store.state.value?.revision).toBe(loaded.revision)
    expect(store.busy.value).toBeNull()
  })

  it('leaves the badge as it was when the change fails', async () => {
    vi.mocked(apiJson)
      .mockResolvedValueOnce({ ...loaded, locked: false })
      .mockRejectedValueOnce(new Error('nope'))
    const { store } = setup()
    await store.load()

    await expect(store.setProtection(true)).rejects.toThrow('nope')

    expect(store.state.value?.locked).toBe(false)
    expect(store.busy.value).toBeNull()
  })

  it('keeps a protection change when an older load lands after it', async () => {
    let release!: (value: BookChaptersState) => void
    vi.mocked(apiJson)
      .mockResolvedValueOnce({ ...loaded, locked: false })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve
          }),
      )
      .mockResolvedValueOnce({ locked: true })
    const { store } = setup()
    await store.load()
    const stale = store.load({ silent: true })

    await store.setProtection(true)
    release({ ...loaded, locked: false })
    await stale

    expect(store.state.value?.locked).toBe(true)
  })

  it('changes the flag in place so the draft built on the state stays', async () => {
    vi.mocked(apiJson)
      .mockResolvedValueOnce({ ...loaded, locked: false })
      .mockResolvedValueOnce({ locked: true })
    const { store } = setup()
    await store.load()
    const before = store.state.value

    await store.setProtection(true)

    expect(store.state.value).toBe(before)
  })
})
