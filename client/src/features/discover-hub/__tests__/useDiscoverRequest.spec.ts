import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { BookRequestItem, DiscoverSuggestion, NewReleaseItem } from '@bookorbit/types'
import { ApiError } from '@/lib/api-json'
import { asReleaseSuggestion } from '../lib/release-suggestion'

interface ToastOptions {
  action?: { label: string; onClick: () => void }
}
const mocks = vi.hoisted(() => ({
  requestSuggestion: vi.fn<(payload: unknown) => Promise<unknown>>(),
  recordRequests: vi.fn<(ids: number[]) => Promise<void>>(),
  cancelRequests: vi.fn<(ids: number[]) => Promise<{ cancelled: number[]; failed: number[] }>>(),
  requestNewRelease: vi.fn<(id: number, formats?: string[]) => Promise<unknown>>(),
  offerSeries: vi.fn<(target: unknown, options: unknown) => Promise<void>>(),
  success: vi.fn<(message: string, options?: ToastOptions) => void>(),
  error: vi.fn<(message: string) => void>(),
}))
vi.mock('vue-sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('../api/discover-hub', () => mocks)
vi.mock('@/features/new-releases/api/new-releases', () => mocks)
vi.mock('@/features/new-releases/composables/useSeriesBooks', () => ({ useSeriesBooks: () => ({ offerSeries: mocks.offerSeries }) }))

import { onDiscoverRequestChange, useDiscoverRequest } from '../composables/useDiscoverRequest'

const book: DiscoverSuggestion = {
  title: 'Other',
  workKey: 'other',
  authors: ['Robin Lake'],
  narrators: [],
  links: [{ source: 'audible', id: 'B0OTHER', url: 'https://www.audible.com/pd/B0OTHER' }],
  coverShape: 'square',
  coverUrl: null,
  score: 1,
  reasons: [],
  sourceScores: {},
}
const release = asReleaseSuggestion({
  id: 1,
  title: 'Next',
  authors: ['Jane Writer'],
  authorLinks: [],
  seriesId: null,
  providerIds: { hardcover: 'next', audible: 'B0NEXT' },
  isbn13: null,
  seriesName: 'The Saga',
  seriesIndex: 4,
  coverUrl: null,
  ebookDate: '2027-03-09',
  audiobookDate: null,
  releaseDate: '2027-03-09',
  matchedFollows: [],
  state: null,
  workKey: 'next',
} satisfies NewReleaseItem)

describe('requesting from Discover', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.requestSuggestion.mockResolvedValue({ outcome: 'requested', requested: ['ebook', 'audiobook'], requestIds: [1, 2] })
    mocks.requestNewRelease.mockResolvedValue({ requested: ['ebook'], requestIds: [3] })
    mocks.cancelRequests.mockResolvedValue({ cancelled: [1, 2], failed: [] })
  })

  it('leaves the formats to the server, tells the page, and takes both requests back on Undo', async () => {
    const changed = vi.fn<(workKey: string, requested: boolean) => void>()
    const scope = effectScope()
    scope.run(() => onDiscoverRequestChange(changed))
    expect(await useDiscoverRequest().request({ ...book, releaseDate: '2027-05' })).toBe('requested')
    const [payload] = mocks.requestSuggestion.mock.calls[0]!
    expect(payload).toMatchObject({ work: { workKey: 'other', title: 'Other' } })
    expect(payload).not.toHaveProperty('formats')
    expect(payload).not.toHaveProperty('releaseDate')
    await flushPromises()
    expect(changed).toHaveBeenCalledExactlyOnceWith('other', true)
    expect(mocks.offerSeries).not.toHaveBeenCalled()

    const [message, options] = mocks.success.mock.calls[0]!
    expect(message).toBe('Requested Other in both formats')
    options!.action!.onClick()
    await flushPromises()
    expect(mocks.cancelRequests).toHaveBeenCalledWith([1, 2])
    expect(mocks.success).toHaveBeenLastCalledWith('Cancelled the request for Other')
    expect(changed).toHaveBeenLastCalledWith('other', false)
    scope.stop()
  })

  it('says so when Undo could not take a request back', async () => {
    mocks.cancelRequests.mockResolvedValue({ cancelled: [1], failed: [2] })
    await useDiscoverRequest().request(book, ['ebook'])
    expect(mocks.requestSuggestion).toHaveBeenCalledWith(expect.objectContaining({ formats: ['ebook'] }))
    mocks.success.mock.calls[0]![1]!.action!.onClick()
    await flushPromises()
    expect(mocks.error).toHaveBeenCalledWith('Could not cancel that request.')
  })

  it('requests a new release by its own route and offers the earlier books of its series', async () => {
    await useDiscoverRequest().request(release)
    expect(mocks.requestNewRelease).toHaveBeenCalledWith(1, undefined)
    expect(mocks.requestSuggestion).not.toHaveBeenCalled()
    expect(mocks.offerSeries).toHaveBeenCalledWith(
      { name: 'The Saga', author: 'Jane Writer', title: 'Next', seriesIndex: 4, hardcoverIds: ['next'], audibleAsins: ['B0NEXT'] },
      { onlyEarlier: true },
    )
  })

  it('opens the form once when the server cannot tell where the book goes', async () => {
    const hub = useDiscoverRequest()
    mocks.requestSuggestion.mockResolvedValue({ outcome: 'choose', reason: 'library', formats: [], libraries: [] })
    expect(await hub.request(book, ['ebook'])).toBe('choose')
    expect(hub.takeChoice('next')).toBeNull()
    expect(hub.takeChoice('other')).toMatchObject({ formats: ['ebook'] })
    expect(hub.takeChoice('other')).toBeNull()

    mocks.requestNewRelease.mockRejectedValue(new ApiError('Pick a library', 400, null, null))
    expect(await hub.request(release)).toBe('choose')
    expect(hub.takeChoice('next')?.formats).toBeUndefined()
    expect(mocks.success).not.toHaveBeenCalled()
  })

  it('reports a failure and lets the reader try again', async () => {
    const hub = useDiscoverRequest()
    mocks.requestNewRelease.mockRejectedValueOnce(new ApiError('Down', 500, null, null))
    expect(await hub.request(release)).toBe('failed')
    expect(mocks.error).toHaveBeenCalled()
    expect(hub.sending.has('next')).toBe(false)
    expect(await hub.request(release)).toBe('requested')
  })

  it('sends one request for a double click', async () => {
    const hub = useDiscoverRequest()
    await Promise.all([hub.request(book), hub.request(book)])
    expect(mocks.requestSuggestion).toHaveBeenCalledTimes(1)
  })

  it('lists what the form sent, and stays quiet when only the listing fails', async () => {
    mocks.recordRequests.mockRejectedValue(new Error('offline'))
    await useDiscoverRequest().recordSent(book, [{ id: 31 } as BookRequestItem])
    expect(mocks.recordRequests).toHaveBeenCalledWith([31])
    expect(mocks.error).not.toHaveBeenCalled()
  })
})
