import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneSkipStatus } from '@bookorbit/types'

import * as api from '../api/scene-skip.api'
import { SCENE_SKIP_POLL_MS, useSceneSkipBook } from '../composables/useSceneSkipBook'

vi.mock('../api/scene-skip.api', () => ({
  fetchSceneSkipStatus: vi.fn<typeof api.fetchSceneSkipStatus>(),
  fetchSceneSkipEstimate: vi.fn<typeof api.fetchSceneSkipEstimate>(),
  startSceneSkipScan: vi.fn<typeof api.startSceneSkipScan>(),
}))

function status(over: Partial<SceneSkipStatus> = {}): SceneSkipStatus {
  return {
    state: 'none',
    fileId: 4,
    scenes: [],
    sections: [],
    done: 0,
    total: 0,
    error: null,
    scannedAt: null,
    canScan: true,
    matchesRule: true,
    cost: null,
    model: null,
    ...over,
  }
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await nextTick()
}

describe('useSceneSkipBook', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(api.fetchSceneSkipStatus).mockResolvedValue(status())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })

  it('loads the status and checks on a running scan until it ends', async () => {
    vi.mocked(api.fetchSceneSkipStatus)
      .mockResolvedValueOnce(status({ state: 'running', done: 1, total: 4 }))
      .mockResolvedValueOnce(status({ state: 'ready', cost: 0.01 }))
    const scope = effectScope()
    const book = scope.run(() => useSceneSkipBook(ref(1)))!
    await flush()
    expect(book.running.value).toBe(true)
    await vi.advanceTimersByTimeAsync(SCENE_SKIP_POLL_MS)
    await flush()
    expect(book.status.value?.state).toBe('ready')
    expect(api.fetchSceneSkipStatus).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(SCENE_SKIP_POLL_MS * 2)
    expect(api.fetchSceneSkipStatus).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('works out the estimate, and keeps its error', async () => {
    vi.mocked(api.fetchSceneSkipEstimate).mockResolvedValueOnce({
      fileId: 4,
      passages: 60,
      words: 90_000,
      cost: 0.02,
      model: 'm',
      basis: 'prices',
      scans: 0,
      matchesRule: true,
    })
    const scope = effectScope()
    const book = scope.run(() => useSceneSkipBook(ref(1)))!
    await book.loadEstimate()
    expect(book.estimate.value?.cost).toBe(0.02)
    vi.mocked(api.fetchSceneSkipEstimate).mockRejectedValueOnce(new Error('No model'))
    await book.loadEstimate()
    expect(book.estimateError.value).toBe('No model')
    scope.stop()
  })

  it('starts a fresh scan, again once one has finished', async () => {
    vi.mocked(api.fetchSceneSkipStatus).mockResolvedValue(status({ state: 'ready' }))
    vi.mocked(api.startSceneSkipScan)
      .mockResolvedValueOnce(status({ state: 'running' }))
      .mockRejectedValueOnce(new Error('Refused'))
    const scope = effectScope()
    const book = scope.run(() => useSceneSkipBook(ref(1)))!
    await flush()
    await expect(book.scan()).resolves.toBe(true)
    expect(api.startSceneSkipScan).toHaveBeenCalledWith(1, true)
    expect(book.status.value?.state).toBe('running')
    await expect(book.scan()).resolves.toBe(false)
    expect(book.startError.value).toBe('Refused')
    scope.stop()
  })

  it('marks a failed load', async () => {
    vi.mocked(api.fetchSceneSkipStatus).mockRejectedValue(new Error('down'))
    const scope = effectScope()
    const book = scope.run(() => useSceneSkipBook(ref(1)))!
    await flush()
    expect(book.loadFailed.value).toBe(true)
    scope.stop()
  })
})
