import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookDockFilingProgress, BookDockFinalizeResult } from '@bookorbit/types'

const apiMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (url: string, init?: RequestInit) => apiMock(url, init) }))

const handlers = new Map<string, (payload?: unknown) => void>()
vi.mock('../useBookDockSummary', () => ({
  getBookDockSocket: () => ({ connected: false, on: (event: string, handler: (payload?: unknown) => void) => handlers.set(event, handler) }),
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
  const { useBookDockFilings } = await import('../useBookDockFilings')
  const { useBookDockFinalize } = await import('../useBookDockFinalize')
  return { store: useBookDockFilings(), useBookDockFinalize }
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

  it('waits for the result when a proxy cuts the request off', async () => {
    vi.useFakeTimers()
    const { useBookDockFinalize } = await load()
    let polls = 0
    apiMock.mockImplementation(async (url) => {
      if (url === '/api/v1/book-dock/finalize') return answer(null, 504)
      return answer({ progress: filing(), result: ++polls < 3 ? null : RESULT })
    })
    const { finalize, result, error, loading } = useBookDockFinalize()
    const done = finalize({ fileIds: [1, 2, 3] })
    await vi.advanceTimersByTimeAsync(3000)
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
