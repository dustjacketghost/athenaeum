import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'

const user = ref<{ id: number } | null>(null)
const granted = vi.hoisted(() => new Set<string>())
const fetchStorygraphSettings = vi.hoisted(() => vi.fn<() => Promise<unknown>>())

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user }) }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission: (name: string) => granted.has(name) }) }))
vi.mock('../../api/storygraph.api', () => ({ fetchStorygraphSettings }))

describe('useStorygraphConnected', () => {
  let scope = effectScope()
  afterEach(() => scope.stop())

  beforeEach(() => {
    scope = effectScope()
    vi.resetModules()
    vi.clearAllMocks()
    user.value = { id: 1 }
    granted.clear()
    granted.add('storygraph_sync')
    fetchStorygraphSettings.mockResolvedValue({ cookiesConfigured: true })
  })

  async function use() {
    const { useStorygraphConnected } = await import('../useStorygraphConnected')
    const result = scope.run(() => useStorygraphConnected())!
    await flushPromises()
    return { ...result, again: () => scope.run(() => useStorygraphConnected())! }
  }

  it('asks once for the whole app', async () => {
    const { connected, ready, again } = await use()
    expect(again().connected.value).toBe(true)
    await flushPromises()
    expect([connected.value, ready.value]).toEqual([true, true])
    expect(fetchStorygraphSettings).toHaveBeenCalledTimes(1)
  })

  it('asks nothing for someone who may not sync with StoryGraph', async () => {
    granted.clear()
    const { connected, ready } = await use()
    expect([connected.value, ready.value]).toEqual([false, true])
    expect(fetchStorygraphSettings).not.toHaveBeenCalled()
  })

  it('forgets one person before asking about the next', async () => {
    const { connected } = await use()
    fetchStorygraphSettings.mockResolvedValue({ cookiesConfigured: false })
    user.value = { id: 2 }
    await flushPromises()
    expect(connected.value).toBe(false)
    expect(fetchStorygraphSettings).toHaveBeenCalledTimes(2)
  })

  it('asks again after a failed check', async () => {
    fetchStorygraphSettings.mockRejectedValueOnce(new Error('offline'))
    const { connected, again } = await use()
    expect(connected.value).toBe(false)
    again()
    await flushPromises()
    expect(connected.value).toBe(true)
  })
})
