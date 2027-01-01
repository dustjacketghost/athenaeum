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

  it.each(['scene_skip', 'romance_io'])('ticks the box for a %s flag and asks for nothing else', async (source) => {
    api.mockReturnValueOnce(reply(200, { ...flagged, source }))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    expect(explicit.draft.value).toBe(true)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it("saves an unticked box as the person's own choice", async () => {
    api.mockReturnValueOnce(reply(200, flagged)).mockReturnValueOnce(reply(200, { ...flagged, explicit: false, source: 'manual' }))
    const explicit = useBookExplicit(ref(1))
    await flushPromises()
    explicit.draft.value = false
    await expect(explicit.saveDraft()).resolves.toBe(true)
    expect(api).toHaveBeenLastCalledWith('/api/v1/books/1/explicit', expect.objectContaining({ method: 'PUT', body: '{"explicit":false}' }))
    expect(explicit.dirty.value).toBe(false)
  })
})
