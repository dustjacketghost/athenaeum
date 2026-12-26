import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useBookDockStatistics } from '../useBookDockStatistics'

const apiMock = vi.fn<(url: string) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (url: string) => apiMock(url) }))

const counts = { totalSizeBytes: 1, byFormat: [{ format: 'epub', count: 1, sizeBytes: 1 }], itemCount: 1, fileCount: 1 }
const ok = { ok: true, json: async () => counts } as Response
const failed = { ok: false, status: 500 } as Response

describe('useBookDockStatistics (fork)', () => {
  beforeEach(() => apiMock.mockReset())

  it('asks for the counts of one dock, or of every dock', async () => {
    apiMock.mockResolvedValue(ok)
    const { statistics, fetchStatistics } = useBookDockStatistics()
    await fetchStatistics()
    await fetchStatistics(7)
    expect(apiMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/book-dock/statistics', '/api/v1/book-dock/statistics?dock=7'])
    expect(statistics.value).toEqual(counts)
  })

  it('drops the counts of the last dock when the next one fails, and keeps them on a failed refresh', async () => {
    apiMock.mockResolvedValueOnce(ok).mockResolvedValue(failed)
    const { statistics, fetchStatistics } = useBookDockStatistics()
    await fetchStatistics(7)
    await fetchStatistics(7)
    expect(statistics.value).toEqual(counts)
    await fetchStatistics('unsorted')
    expect(statistics.value).toBeNull()
  })
})
