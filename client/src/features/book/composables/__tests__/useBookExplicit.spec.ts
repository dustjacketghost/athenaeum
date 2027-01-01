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

describe('useBookExplicit', () => {
  beforeEach(() => api.mockReset())

  it('reports a failed status load and loads again on retry', async () => {
    api.mockReturnValueOnce(reply(500)).mockReturnValueOnce(reply(200, flagged))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.loadFailed.value).toBe(true)
    expect(explicit.info.value).toBeNull()

    await explicit.retry()
    await flushPromises()
    expect(explicit.loadFailed.value).toBe(false)
    expect(explicit.info.value).toEqual(flagged)
  })

  it('asks for no review of a Scene skip flag and loads no scenes', async () => {
    api.mockReturnValueOnce(reply(200, flagged))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.draft.value).toBe(true)
    expect(explicit.needsReview.value).toBe(false)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('asks for a review of a Romance.io flag', async () => {
    api.mockReturnValueOnce(reply(200, { ...flagged, source: 'romance_io', romanceIo: { level: 4, label: 'Explicit open door' } }))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.needsReview.value).toBe(true)
    expect(api).toHaveBeenCalledTimes(1)
  })
})
