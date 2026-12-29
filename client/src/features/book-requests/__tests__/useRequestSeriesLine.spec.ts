import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('useRequestSeriesLine', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('shows the series until someone turns it off', async () => {
    const { useRequestSeriesLine } = await import('../composables/useRequestSeriesLine')
    expect(useRequestSeriesLine().shown.value).toBe(true)
  })

  it('remembers a choice to hide it', async () => {
    const { useRequestSeriesLine } = await import('../composables/useRequestSeriesLine')
    useRequestSeriesLine().setShown(false)
    vi.resetModules()
    const again = await import('../composables/useRequestSeriesLine')
    expect(again.useRequestSeriesLine().shown.value).toBe(false)
  })
})
