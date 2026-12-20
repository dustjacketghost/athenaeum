import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as api from '../api/scene-skip.api'
import { SCENE_SKIP_JOBS_POLL_MS, SCENE_SKIP_SEARCH_DELAY_MS, useSceneSkipJobs } from '../composables/useSceneSkipJobs'

vi.mock('../api/scene-skip.api', () => ({
  fetchSceneSkipScans: vi.fn<typeof api.fetchSceneSkipScans>(),
  fetchSceneSkipSummary: vi.fn<typeof api.fetchSceneSkipSummary>(),
  fetchSceneSkipQueue: vi.fn<typeof api.fetchSceneSkipQueue>(),
  resumeSceneSkipQueue: vi.fn<typeof api.resumeSceneSkipQueue>(),
  clearSceneSkipQueue: vi.fn<typeof api.clearSceneSkipQueue>(),
}))

const summary = { scans: 1, ready: 1, failed: 0, running: 0, withScenes: 1, cost: 0.02, medianCost: 0.02, models: [] }

function mountJobs() {
  let jobs!: ReturnType<typeof useSceneSkipJobs>
  const wrapper = mount(
    defineComponent({
      setup() {
        jobs = useSceneSkipJobs()
        return () => h('div')
      },
    }),
  )
  return { wrapper, jobs: () => jobs }
}

describe('useSceneSkipJobs', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(api.fetchSceneSkipScans).mockResolvedValue({ items: [], total: 0 })
    vi.mocked(api.fetchSceneSkipSummary).mockResolvedValue(summary)
    vi.mocked(api.fetchSceneSkipQueue).mockResolvedValue({ waiting: 0, paused: null })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })

  it('loads the list and totals, then searches and sorts', async () => {
    const { wrapper, jobs } = mountJobs()
    await flushPromises()
    expect(jobs().summary.value).toEqual(summary)
    expect(api.fetchSceneSkipScans).toHaveBeenCalledWith({ q: '', sort: 'scanned', direction: 'desc', offset: 0, limit: 50 })
    jobs().query.value = ' dune '
    await vi.advanceTimersByTimeAsync(SCENE_SKIP_SEARCH_DELAY_MS)
    await flushPromises()
    expect(api.fetchSceneSkipScans).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'dune' }))
    jobs().sortBy('title')
    await flushPromises()
    expect(api.fetchSceneSkipScans).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'title', direction: 'asc' }))
    jobs().sortBy('title')
    await flushPromises()
    expect(api.fetchSceneSkipScans).toHaveBeenLastCalledWith(expect.objectContaining({ direction: 'desc' }))
    jobs().clearSearch()
    expect(jobs().query.value).toBe('')
    wrapper.unmount()
  })

  it('checks again while books wait, and resumes or clears the queue', async () => {
    vi.mocked(api.fetchSceneSkipQueue).mockResolvedValue({ waiting: 2, paused: null })
    const { wrapper, jobs } = mountJobs()
    await flushPromises()
    expect(api.fetchSceneSkipQueue).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(SCENE_SKIP_JOBS_POLL_MS)
    await flushPromises()
    expect(api.fetchSceneSkipQueue).toHaveBeenCalledTimes(2)
    vi.mocked(api.resumeSceneSkipQueue).mockResolvedValue({ waiting: 2, paused: null })
    await jobs().resume()
    vi.mocked(api.clearSceneSkipQueue).mockResolvedValue({ waiting: 0, paused: null })
    await jobs().clear()
    expect(jobs().queue.value).toEqual({ waiting: 0, paused: null })
    wrapper.unmount()
  })

  it('marks a failed list', async () => {
    vi.mocked(api.fetchSceneSkipScans).mockRejectedValue(new Error('down'))
    const { wrapper, jobs } = mountJobs()
    await flushPromises()
    expect(jobs().failed.value).toBe(true)
    wrapper.unmount()
  })
})
