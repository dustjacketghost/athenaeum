import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import type { StorygraphRatingsStatus } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({ hasPermission: vi.fn<(permission: string) => boolean>() }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: mocks.hasPermission }),
}))

vi.mock('../../api/storygraph-ratings.api', () => ({
  fetchStorygraphRatingsStatus: vi.fn<() => Promise<StorygraphRatingsStatus>>(),
  updateStorygraphRatingsEnabled: vi.fn<(enabled: boolean) => Promise<StorygraphRatingsStatus>>(),
  startStorygraphRatingsRun: vi.fn<() => Promise<StorygraphRatingsStatus>>(),
  cancelStorygraphRatingsRun: vi.fn<() => Promise<StorygraphRatingsStatus>>(),
}))

import { fetchStorygraphRatingsStatus, startStorygraphRatingsRun, updateStorygraphRatingsEnabled } from '../../api/storygraph-ratings.api'
import { useStorygraphRatings } from '../useStorygraphRatings'

const mockStatus = vi.mocked(fetchStorygraphRatingsStatus)
const mockStart = vi.mocked(startStorygraphRatingsRun)
const mockEnabled = vi.mocked(updateStorygraphRatingsEnabled)

function status(overrides: Partial<StorygraphRatingsStatus> = {}): StorygraphRatingsStatus {
  return { enabled: true, connected: true, running: false, run: null, ratedBooks: 0, refusal: null, waitingLinks: 0, ...overrides }
}

describe('useStorygraphRatings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mocks.hasPermission.mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps polling while a check runs and stops once it ends', async () => {
    mockStart.mockResolvedValue(status({ running: true }))
    mockStatus.mockResolvedValueOnce(status({ running: true })).mockResolvedValueOnce(status({ ratedBooks: 12 }))
    const ratings = useStorygraphRatings()

    await ratings.start()
    await vi.advanceTimersByTimeAsync(4000)
    await vi.advanceTimersByTimeAsync(4000)
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()

    expect(mockStatus).toHaveBeenCalledTimes(2)
    expect(ratings.status.value?.ratedBooks).toBe(12)
  })

  it('ignores a slow poll that a newer action has overtaken', async () => {
    let answerPoll!: (value: StorygraphRatingsStatus) => void
    mockStatus.mockImplementationOnce(() => new Promise((resolve) => (answerPoll = resolve)))
    mockStatus.mockResolvedValue(status({ running: true }))
    mockStart.mockResolvedValue(status({ running: true }))
    const ratings = useStorygraphRatings()

    const slowPoll = ratings.load()
    await ratings.start()
    answerPoll(status({ running: false }))
    await slowPoll
    expect(ratings.status.value?.running).toBe(true)

    await vi.advanceTimersByTimeAsync(4000)
    expect(mockStatus).toHaveBeenCalledTimes(2)
  })

  it('does not start polling again after the page is left', async () => {
    let answer!: (value: StorygraphRatingsStatus) => void
    mockStatus.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const scope = effectScope()
    const ratings = scope.run(() => useStorygraphRatings())!

    const pending = ratings.load()
    scope.stop()
    answer(status({ running: true }))
    await pending
    await vi.advanceTimersByTimeAsync(8000)

    expect(mockStatus).toHaveBeenCalledTimes(1)
  })

  it('shows the server message when a change fails', async () => {
    mockEnabled.mockRejectedValue(new Error('Connect StoryGraph first'))
    const ratings = useStorygraphRatings()

    await ratings.setEnabled(false)

    expect(ratings.error.value).toBe('Connect StoryGraph first')
    expect(ratings.busy.value).toBe(false)
  })

  it('does not ask the server without the StoryGraph permission', async () => {
    mocks.hasPermission.mockReturnValue(false)
    const ratings = useStorygraphRatings()

    await ratings.load()

    expect(mockStatus).not.toHaveBeenCalled()
    expect(ratings.status.value).toBeNull()
  })

  it('looks again every minute while a link waits, and stops once none does', async () => {
    mockStatus.mockResolvedValueOnce(status({ waitingLinks: 1 })).mockResolvedValue(status())
    const scope = effectScope()
    const ratings = scope.run(() => useStorygraphRatings())!
    await ratings.load()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(mockStatus).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(mockStatus).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(mockStatus).toHaveBeenCalledTimes(2)
    scope.stop()
  })
})
