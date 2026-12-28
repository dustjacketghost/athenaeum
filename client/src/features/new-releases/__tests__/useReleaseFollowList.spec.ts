import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { ReleaseFollow } from '@bookorbit/types'

const listReleaseFollows = vi.hoisted(() => vi.fn<() => Promise<{ items: ReleaseFollow[]; total: number }>>())
const setFollowAutoRequest = vi.hoisted(() => vi.fn<(id: number, autoRequest: boolean) => Promise<ReleaseFollow>>())

vi.mock('../api/new-releases', () => ({ listReleaseFollows, setFollowAutoRequest }))

import { useReleaseFollowList } from '../composables/useNewReleases'

const follow = { id: 5, kind: 'series', name: 'The Saga', autoRequest: false } as ReleaseFollow

describe('useReleaseFollowList', () => {
  it('keeps a switch saved while the list was loading again', async () => {
    listReleaseFollows.mockResolvedValueOnce({ items: [follow], total: 1 })
    setFollowAutoRequest.mockResolvedValue({ ...follow, autoRequest: true })
    const list = useReleaseFollowList()
    await list.load()

    let finish: (page: { items: ReleaseFollow[]; total: number }) => void = () => {}
    listReleaseFollows.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const reload = list.load()
    await list.setAutoRequest(follow, true)
    finish({ items: [follow], total: 1 })
    await reload
    await flushPromises()
    expect(list.items.value[0]?.autoRequest).toBe(true)

    listReleaseFollows.mockResolvedValueOnce({ items: [follow], total: 1 })
    await list.load()
    expect(list.items.value[0]?.autoRequest).toBe(false)
  })
})
