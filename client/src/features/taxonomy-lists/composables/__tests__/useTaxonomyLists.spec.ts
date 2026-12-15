import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ isSuperuser: { value: false } }) }))

import { api } from '@/lib/api'
import { useTaxonomyLists } from '../useTaxonomyLists'

const mockApi = vi.mocked(api)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('useTaxonomyLists', () => {
  it('forgets whether the lists are on when a later overview read fails', async () => {
    mockApi.mockResolvedValueOnce(json({ enabled: false, words: [], translations: [], ageGroups: [] }))
    mockApi.mockResolvedValueOnce(json({ message: 'nope' }, 500))
    const lists = useTaxonomyLists()
    await lists.load()
    expect(lists.overviewLoaded.value).toBe(true)
    await lists.load()
    expect(lists.overviewLoaded.value).toBe(false)
    expect(lists.loadFailed.value).toBe(true)
  })
})
