import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))

import { api } from '@/lib/api'
import { useUserAgeGroupLimit } from '../composables/useUserAgeGroupLimit'

const mockApi = vi.mocked(api)
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('useUserAgeGroupLimit', () => {
  beforeEach(() => {
    mockApi.mockReset()
  })

  it("loads the person's limit and saves only what changed", async () => {
    mockApi.mockResolvedValueOnce(json({ hiddenAgeGroupIds: [4], hideUnassigned: false, exempt: false }))
    const limit = useUserAgeGroupLimit(ref(7))
    await flushPromises()

    expect(mockApi).toHaveBeenCalledWith('/api/v1/users/7/age-group-limit')
    expect(limit.canSee(4)).toBe(false)
    expect(limit.canSee(1)).toBe(true)
    expect(limit.dirty.value).toBe(false)

    limit.toggle(4)
    limit.toggle(4)
    expect(limit.dirty.value).toBe(false)

    limit.toggle(3)
    limit.toggleUnassigned()
    expect(limit.dirty.value).toBe(true)

    mockApi.mockResolvedValueOnce(json({ hiddenAgeGroupIds: [3, 4], hideUnassigned: true, exempt: false }))
    await expect(limit.save()).resolves.toBe(true)

    const [url, init] = mockApi.mock.calls[1] as [string, RequestInit]
    expect(url).toBe('/api/v1/users/7/age-group-limit')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({ hiddenAgeGroupIds: [4, 3], hideUnassigned: true })
    expect(limit.dirty.value).toBe(false)
  })

  it('reports a failed save and keeps the unsaved choice', async () => {
    mockApi.mockResolvedValueOnce(json({ hiddenAgeGroupIds: [], hideUnassigned: false, exempt: false }))
    const limit = useUserAgeGroupLimit(ref(2))
    await flushPromises()

    limit.toggle(1)
    mockApi.mockResolvedValueOnce(new Response(null, { status: 403 }))
    await expect(limit.save()).resolves.toBe(false)

    expect(limit.saveFailed.value).toBe(true)
    expect(limit.canSee(1)).toBe(false)
    expect(limit.dirty.value).toBe(true)
  })

  it('does not load without a person', async () => {
    useUserAgeGroupLimit(ref(undefined))
    await flushPromises()
    expect(mockApi).not.toHaveBeenCalled()
  })
})
