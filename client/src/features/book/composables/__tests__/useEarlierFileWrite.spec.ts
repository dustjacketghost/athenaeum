import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiJson } from '@/lib/api-json'
import { useEarlierFileWrite } from '../useEarlierFileWrite'

vi.mock('@/lib/api-json', () => ({ apiJson: vi.fn<typeof apiJson>() }))

const scope = effectScope()
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('useEarlierFileWrite', () => {
  it('follows the rewrite while a save waits, and forgets it once the save is through', async () => {
    vi.mocked(apiJson)
      .mockResolvedValueOnce({ active: true, percent: 10 })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ active: true, percent: 60 })
      .mockResolvedValue({ active: false, percent: null })
    const waiting = ref(false)
    const { earlierWrite } = scope.run(() => useEarlierFileWrite(ref(1), waiting))!

    await vi.advanceTimersByTimeAsync(5000)
    expect(apiJson).not.toHaveBeenCalled()

    waiting.value = true
    await nextTick()
    expect(earlierWrite.value).toBeNull()
    await vi.advanceTimersByTimeAsync(1000)
    expect(earlierWrite.value).toEqual({ percent: 10 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(earlierWrite.value).toEqual({ percent: 10 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(earlierWrite.value).toEqual({ percent: 60 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(earlierWrite.value).toBeNull()

    const calls = vi.mocked(apiJson).mock.calls.length
    waiting.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(apiJson).toHaveBeenCalledTimes(calls)
  })
})
