import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  return { enabled: true, connected: true, running: false, run: null, ratedBooks: 0, ...overrides }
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
})
