import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgeGroup } from '@bookorbit/types'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))

import { api } from '@/lib/api'

const mockApi = vi.mocked(api)

const group = (id: number, name: string, position: number): AgeGroup => ({ id, name, ages: null, icon: null, position })

async function freshComposable() {
  vi.resetModules()
  const { useAgeGroups } = await import('../composables/useAgeGroups')
  return useAgeGroups()
}

describe('useAgeGroups', () => {
  beforeEach(() => {
    mockApi.mockReset()
  })

  it('loads the list once, in its saved order', async () => {
    mockApi.mockResolvedValue(new Response(JSON.stringify([group(2, 'Adult', 3), group(1, 'Middle Grade', 0)]), { status: 200 }))
    const ageGroups = await freshComposable()

    await Promise.all([ageGroups.ensureLoaded(), ageGroups.ensureLoaded()])
    await ageGroups.ensureLoaded()

    expect(mockApi).toHaveBeenCalledTimes(1)
    expect(ageGroups.ageGroups.value.map((row) => row.name)).toEqual(['Middle Grade', 'Adult'])
    expect(ageGroups.byId.value.get(2)?.name).toBe('Adult')
  })

  it('gives each age group a colour slot by its place in the list, repeating after four', async () => {
    const ageGroups = await freshComposable()
    ageGroups.setGroups([1, 2, 3, 4, 5].map((id) => group(id, `G${id}`, id)))

    expect([1, 2, 3, 4, 5].map((id) => ageGroups.tintOf(id))).toEqual([0, 1, 2, 3, 0])
    expect(ageGroups.tintOf(99)).toBe(0)
  })

  it('keeps a newer list published while an older request was still loading', async () => {
    let answer: (response: Response) => void = () => {}
    mockApi.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)))
    const ageGroups = await freshComposable()

    const loading = ageGroups.ensureLoaded()
    ageGroups.setGroups([group(1, 'Renamed', 0)])
    answer(new Response(JSON.stringify([group(1, 'Old name', 0)]), { status: 200 }))
    await loading

    expect(ageGroups.ageGroups.value.map((row) => row.name)).toEqual(['Renamed'])
  })

  it('stays empty and can try again when the list fails to load', async () => {
    mockApi.mockResolvedValueOnce(new Response(null, { status: 500 }))
    const ageGroups = await freshComposable()

    await ageGroups.ensureLoaded()
    expect(ageGroups.loaded.value).toBe(false)

    mockApi.mockResolvedValueOnce(new Response(JSON.stringify([group(1, 'Young Adult', 0)]), { status: 200 }))
    await ageGroups.ensureLoaded()
    expect(ageGroups.ageGroups.value).toHaveLength(1)
  })
})
