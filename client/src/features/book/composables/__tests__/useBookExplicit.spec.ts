import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.fn<(...args: unknown[]) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: unknown[]) => api(...args) }))

import { useBookExplicit } from '../useBookExplicit'

function reply(status: number, body: unknown = {}) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }))
}

const flagged = { explicit: true, source: 'scene_skip', updatedAt: '2026-12-11T12:00:00Z' }
const passages = { fileId: 4, scannedAt: null, passages: [] }

describe('useBookExplicit', () => {
  beforeEach(() => api.mockReset())

  it('reports a failed status load and loads again on retry', async () => {
    api.mockReturnValueOnce(reply(500)).mockReturnValueOnce(reply(200, flagged)).mockReturnValueOnce(reply(200, passages))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.loadFailed.value).toBe(true)
    expect(explicit.info.value).toBeNull()

    await explicit.retry()
    await flushPromises()
    expect(explicit.loadFailed.value).toBe(false)
    expect(explicit.info.value).toEqual(flagged)
    expect(explicit.passages.value).toEqual(passages)
  })

  it('tells a failed passage load apart from a scan with no scenes', async () => {
    api.mockReturnValueOnce(reply(200, flagged)).mockReturnValueOnce(reply(500)).mockReturnValueOnce(reply(200, passages))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.passagesFailed.value).toBe(true)
    expect(explicit.passages.value).toBeNull()

    await explicit.retry()
    expect(explicit.passagesFailed.value).toBe(false)
    expect(explicit.passages.value).toEqual(passages)
  })

  it('asks for a review of a Romance.io flag without loading scenes', async () => {
    api.mockReturnValueOnce(reply(200, { ...flagged, source: 'romance_io', romanceIo: { level: 4, label: 'Explicit open door' } }))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.needsReview.value).toBe(true)
    expect(api).toHaveBeenCalledTimes(1)
  })
})
