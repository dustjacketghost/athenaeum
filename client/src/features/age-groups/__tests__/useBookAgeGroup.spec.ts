import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))

import { api } from '@/lib/api'
import { useBookAgeGroup } from '../composables/useBookAgeGroup'

const mockApi = vi.mocked(api)

describe('useBookAgeGroup', () => {
  beforeEach(() => {
    mockApi.mockReset()
  })

  it('saves the picked age group for the book', async () => {
    const book = ref<{ id: number; ageGroupId?: number | null }>({ id: 5, ageGroupId: 1 })
    const ageGroup = useBookAgeGroup(book)
    ageGroup.draft.value = 2
    expect(ageGroup.dirty.value).toBe(true)

    mockApi.mockResolvedValueOnce(new Response(null, { status: 200 }))
    await expect(ageGroup.save()).resolves.toBe(true)

    const [url, init] = mockApi.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/v1/books/5/age-group')
    expect(JSON.parse(init.body as string)).toEqual({ ageGroupId: 2 })
    expect(ageGroup.dirty.value).toBe(false)
  })

  it('records what was sent even if the pick is reset while saving', async () => {
    let answer: (response: Response) => void = () => {}
    mockApi.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)))
    const ageGroup = useBookAgeGroup(ref({ id: 5, ageGroupId: 1 }))
    ageGroup.draft.value = 2

    const saving = ageGroup.save()
    ageGroup.reset()
    answer(new Response(null, { status: 200 }))
    await saving

    expect(ageGroup.saved.value).toBe(2)
    expect(ageGroup.draft.value).toBe(2)
  })

  it('does not call the server when nothing changed', async () => {
    const ageGroup = useBookAgeGroup(ref({ id: 5, ageGroupId: null }))
    await expect(ageGroup.save()).resolves.toBe(true)
    expect(mockApi).not.toHaveBeenCalled()
  })

  it('follows a new book but keeps an unsaved pick on the same book', async () => {
    const book = ref<{ id: number; ageGroupId?: number | null }>({ id: 5, ageGroupId: 1 })
    const ageGroup = useBookAgeGroup(book)

    ageGroup.draft.value = 3
    book.value = { id: 5, ageGroupId: 2 }
    await nextTick()
    expect(ageGroup.draft.value).toBe(3)
    expect(ageGroup.saved.value).toBe(2)

    book.value = { id: 6 }
    await nextTick()
    expect(ageGroup.draft.value).toBeNull()

    ageGroup.draft.value = 4
    ageGroup.reset()
    expect(ageGroup.draft.value).toBeNull()
  })
})
