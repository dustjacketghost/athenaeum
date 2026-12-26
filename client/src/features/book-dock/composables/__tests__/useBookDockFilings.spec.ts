import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookDockFilingProgress, BookDockFinalizeResult } from '@bookorbit/types'

const apiMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (url: string, init?: RequestInit) => apiMock(url, init) }))

const handlers = new Map<string, (payload?: unknown) => void>()
const disconnectMock = vi.fn<() => void>()
vi.mock('../useBookDockSummary', () => ({
  getBookDockSocket: () => ({ connected: false, on: (event: string, handler: (payload?: unknown) => void) => handlers.set(event, handler) }),
  disconnectBookDockSocket: disconnectMock,
}))

const RESULT: BookDockFinalizeResult = { total: 3, succeeded: 3, failed: 0, results: [] }

function answer(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as Response
}

function filing(patch: Partial<BookDockFilingProgress> = {}): BookDockFilingProgress {
  return { runId: 'r1', status: 'filing', total: 3, done: 1, failed: 0, currentTitle: 'Dune', ...patch }
}

async function load() {
  vi.resetModules()
  handlers.clear()
  const { useBookDockFilings, resetBookDockFilings } = await import('../useBookDockFilings')
  const { useBookDockFinalize } = await import('../useBookDockFinalize')
  return { store: useBookDockFilings(), resetBookDockFilings, useBookDockFinalize }
}

function send(progress: BookDockFilingProgress) {
  handlers.get('book-dock:filing')!(progress)
}

beforeEach(() => {
  apiMock.mockReset()
  vi.useRealTimers()
})

describe('useBookDockFilings', () => {
  it('follows progress and never goes back to an older count', async () => {
    const { store } = await load()
    store.follow()
    send(filing({ done: 2 }))
    send(filing({ done: 1 }))
    expect(store.filings.value).toEqual([filing({ done: 2 })])

    send(filing({ done: 3, status: 'finished' }))
    send(filing({ done: 3 }))
    expect(store.filings.value[0]!.status).toBe('finished')
  })

  it('drops a filing that ended while the connection was down, and picks up one still going', async () => {
    const { store } = await load()
    store.follow()
    send(filing({ runId: 'gone' }))
    apiMock.mockResolvedValue(answer([filing({ runId: 'going', done: 2 })]))
    handlers.get('connect')!()
    await flushPromises()

    expect(store.filings.value.map((entry) => entry.runId)).toEqual(['going'])
  })

  it('stays stopping when an answer from before the stop comes in late', async () => {
    const { store } = await load()
    store.follow()
    send(filing())
    apiMock.mockResolvedValue(answer(filing({ status: 'stopping' })))
    await store.stop('r1')
    send(filing())

    expect(store.filings.value[0]!.status).toBe('stopping')
  })

  it('does not bring back a filing closed while the list was loading', async () => {
    const { store } = await load()
    store.follow()
    send(filing())
    let respond!: (response: Response) => void
    apiMock.mockReturnValue(new Promise((resolve) => (respond = resolve)))
    handlers.get('connect')!()
    send(filing({ done: 3, status: 'finished' }))
    store.dismiss('r1')
    respond(answer([filing()]))
    await flushPromises()

    expect(store.filings.value).toEqual([])
  })

  it('leaves nothing for the next account after a sign-out', async () => {
    const { store, resetBookDockFilings } = await load()
    store.follow()
    store.begin('r1', 3)
    let respond!: (response: Response) => void
    apiMock.mockReturnValue(new Promise((resolve) => (respond = resolve)))
    handlers.get('connect')!()
    resetBookDockFilings()
    respond(answer([filing()]))
    await flushPromises()
    store.finish('r1', RESULT)

    expect(disconnectMock).toHaveBeenCalledOnce()
    expect(store.filings.value).toEqual([])
  })
})

describe('useBookDockFinalize', () => {
  it('names the filing in the request and settles it when the answer comes', async () => {
    const { useBookDockFinalize } = await load()
    apiMock.mockResolvedValue(answer(RESULT))
    const { finalize, result, runId, progress } = useBookDockFinalize()
    await finalize({ fileIds: [1, 2, 3] })

    expect(JSON.parse(apiMock.mock.calls[0]![1]!.body as string)).toEqual({ fileIds: [1, 2, 3], runId: runId.value })
    expect(result.value).toEqual(RESULT)
    expect(progress.value).toMatchObject({ status: 'finished', total: 3, done: 3 })
  })

  it('has something to show from the start, and keeps it when the server has not listed it yet', async () => {
    const { store, useBookDockFinalize } = await load()
    let respond!: (response: Response) => void
    apiMock.mockImplementation((url) =>
      url === '/api/v1/book-dock/finalize' ? new Promise((resolve) => (respond = resolve)) : Promise.resolve(answer([])),
    )
    const { finalize, progress } = useBookDockFinalize(() => 3)
    const done = finalize({ fileIds: [1, 2, 3] })
    handlers.get('connect')!()
    await flushPromises()
    expect(progress.value).toMatchObject({ status: 'filing', total: 3, done: 0 })

    respond(answer(RESULT))
    await done
    expect(store.filings.value[0]!.status).toBe('finished')
  })

  it('waits for the result when a proxy cuts the request off', async () => {
    vi.useFakeTimers()
    const { useBookDockFinalize } = await load()
    let polls = 0
    apiMock.mockImplementation(async (url) => {
      if (url === '/api/v1/book-dock/finalize') return answer(null, 504)
      return answer({ progress: filing({ runId: url.split('/').at(-1)! }), result: ++polls < 3 ? null : RESULT })
    })
    const { finalize, result, error, loading, progress } = useBookDockFinalize()
    const done = finalize({ fileIds: [1, 2, 3] })
    await vi.advanceTimersByTimeAsync(3000)
    expect(progress.value).toMatchObject({ done: 1, total: 3, currentTitle: 'Dune' })
    expect(loading.value).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
    await done

    expect(polls).toBe(3)
    expect(result.value).toEqual(RESULT)
    expect(error.value).toBeNull()
  })

  it('reports the failure when the server does not know the filing', async () => {
    const { useBookDockFinalize } = await load()
    apiMock.mockImplementation(async (url) =>
      url === '/api/v1/book-dock/finalize' ? answer({ message: 'Internal server error' }, 500) : answer(null, 404),
    )
    const { finalize, result, error, loading } = useBookDockFinalize()
    await finalize({ fileIds: [1] })

    expect(result.value).toBeNull()
    expect(error.value).toBe('Internal server error')
    expect(loading.value).toBe(false)
  })
})
