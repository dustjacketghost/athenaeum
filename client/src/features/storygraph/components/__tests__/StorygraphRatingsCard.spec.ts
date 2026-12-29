import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import type { StorygraphRatingsRun, StorygraphRatingsStatus, StorygraphRefusal } from '@bookorbit/types'
import StorygraphRatingsCard from '../StorygraphRatingsCard.vue'

const status = ref<StorygraphRatingsStatus | null>(null)

vi.mock('../../composables/useStorygraphRatings', () => ({
  useStorygraphRatings: () => ({
    status,
    busy: ref(false),
    error: ref(null),
    load: vi.fn<() => Promise<void>>(),
    setEnabled: vi.fn<() => Promise<void>>(),
    start: vi.fn<() => Promise<void>>(),
    cancel: vi.fn<() => Promise<void>>(),
  }),
}))

function makeStatus(overrides: Partial<StorygraphRatingsStatus> = {}): StorygraphRatingsStatus {
  return { enabled: true, connected: true, running: false, run: null, ratedBooks: 4310, refusal: null, waitingLinks: 0, ...overrides }
}

function refusal(overrides: Partial<StorygraphRefusal> = {}): StorygraphRefusal {
  return {
    reason: 'bot_check',
    status: 403,
    since: '2026-12-29T13:41:00.000Z',
    lastTriedAt: '2026-12-29T17:53:00.000Z',
    lastAnsweredAt: '2026-12-28T13:41:00.000Z',
    nextTryAt: '2026-12-29T18:08:00.000Z',
    ...overrides,
  }
}

const blockedRun = {
  trigger: 'scheduled',
  startedAt: '2026-12-29T13:41:00.000Z',
  finishedAt: '2026-12-29T13:41:01.000Z',
  cancelled: false,
  stoppedReason: 'blocked',
  processed: 0,
  rated: 0,
  unrated: 0,
  noMatch: 0,
  failed: 0,
} satisfies StorygraphRatingsRun

describe('StorygraphRatingsCard', () => {
  beforeEach(() => {
    status.value = makeStatus()
  })

  it('says why StoryGraph refuses, since when, and when it is tried next', () => {
    status.value = makeStatus({ refusal: refusal(), run: blockedRun, waitingLinks: 1 })
    const text = mount(StorygraphRatingsCard).text()

    expect(text).toContain("StoryGraph's bot check is blocking requests (code 403)")
    expect(text).toMatch(/Since .+ · Last worked .+ · Next try /)
    expect(text).toContain('1 link waiting to go through')
    expect(text).not.toContain('turned the requests away')
  })

  it('leaves out what it does not know', () => {
    status.value = makeStatus({ refusal: refusal({ reason: 'signed_out', status: null, lastAnsweredAt: null, nextTryAt: null }) })
    const text = mount(StorygraphRatingsCard).text()

    expect(text).toContain('Paste fresh cookies above.')
    expect(text).not.toContain('code')
    expect(text).not.toContain('Last worked')
    expect(text).not.toContain('Next try')
  })

  it('shows nothing extra while StoryGraph answers', () => {
    expect(mount(StorygraphRatingsCard).text()).not.toMatch(/Since|waiting/)
  })

  it('tells the page when a waiting link went through', async () => {
    status.value = makeStatus({ waitingLinks: 1 })
    const wrapper = mount(StorygraphRatingsCard)
    await flushPromises()
    expect(wrapper.emitted('linksChanged')).toBeUndefined()

    status.value = makeStatus()
    await nextTick()
    expect(wrapper.emitted('linksChanged')).toHaveLength(1)
  })
})
