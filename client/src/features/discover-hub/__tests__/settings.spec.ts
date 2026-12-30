import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import type { DiscoverRequestedBook, DiscoverRequestedPage, NewReleasesOverview, ReleaseFollow } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({
  getNewReleases: vi.fn<() => Promise<Partial<NewReleasesOverview>>>(),
  followAllForReleases: vi.fn<(kind: string, includeUnfollowed?: boolean) => Promise<{ added: number; skipped: number; skippedNames: string[] }>>(),
  listReleaseFollows: vi.fn<() => Promise<{ items: ReleaseFollow[]; total: number }>>(),
  unfollowForReleases: vi.fn<(id: number) => Promise<void>>(),
  followForReleases: vi.fn<(input: unknown) => Promise<unknown>>(),
  saveNewReleasesSettings: vi.fn<(settings: unknown) => Promise<unknown>>(),
  setNewReleaseHidden: vi.fn<() => Promise<void>>(),
  setFollowAutoRequest: vi.fn<(id: number, autoRequest: boolean) => Promise<ReleaseFollow>>(),
  getRequestedBooks: vi.fn<(offset: number) => Promise<DiscoverRequestedPage>>(),
  cancelRequests: vi.fn<(ids: number[]) => Promise<{ cancelled: number[]; failed: number[] }>>(),
}))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>(), error: vi.fn<() => void>() } }))
vi.mock('@/features/new-releases/api/new-releases', () => mocks)
vi.mock('../api/discover-hub', () => mocks)

import ComingSoonSettings from '../components/ComingSoonSettings.vue'
import FollowingSettings from '../components/FollowingSettings.vue'
import RequestedBooks from '../components/RequestedBooks.vue'

const ConfirmDialog = defineComponent({
  name: 'ConfirmDialog',
  props: { open: Boolean, title: String, description: String, confirmLabel: String, cancelLabel: String, busy: Boolean, destructive: Boolean },
  emits: ['confirm', 'cancel'],
  template: '<div />',
})
const RouterLink = { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' }
vi.mock('vue-router', () => ({ RouterLink: { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' } }))
const global = { stubs: { ConfirmDialog, RouterLink } }
enableAutoUnmount(afterEach)

const overview = {
  items: [],
  followCounts: { author: 2, series: 1 },
  server: { defaultFormat: 'both', defaultDelivery: 'suggest', language: 'en', languageStrict: false },
  user: { delivery: null, retentionDays: 30 },
  effectiveDelivery: 'suggest',
  lastCheckedAt: '2026-12-28T00:00:00.000Z',
} satisfies Partial<NewReleasesOverview>
const saga: ReleaseFollow = {
  id: 2,
  kind: 'series',
  name: 'The Saga',
  authorHint: null,
  authorId: null,
  seriesId: 9,
  autoRequest: false,
  createdAt: '2026-12-28T00:00:00.000Z',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getNewReleases.mockResolvedValue(overview)
  mocks.listReleaseFollows.mockResolvedValue({ items: [saga, { ...saga, id: 3, kind: 'author', name: 'Jane Writer' }], total: 2 })
  mocks.followAllForReleases.mockResolvedValue({ added: 3, skipped: 0, skippedNames: [] })
})

describe('Coming soon settings', () => {
  it('saves how long released books stay listed and how new books arrive', async () => {
    const wrapper = mount(ComingSoonSettings)
    await flushPromises()
    expect(wrapper.text()).toContain('Last checked')
    await wrapper.get('[data-testid="new-releases-retention"]').setValue('60')
    await flushPromises()
    expect(mocks.saveNewReleasesSettings).toHaveBeenLastCalledWith({ retentionDays: 60 })
    for (const [choice, delivery] of [
      ['series', 'series'],
      ['request', 'request'],
      ['default', null],
    ] as const) {
      await wrapper.get('[data-testid="new-releases-delivery"]').setValue(choice)
      await flushPromises()
      expect(mocks.saveNewReleasesSettings).toHaveBeenLastCalledWith({ delivery })
    }
  })
})

describe('Following', () => {
  it('asks before following again what was unfollowed on purpose', async () => {
    mocks.followAllForReleases.mockResolvedValueOnce({ added: 3, skipped: 2, skippedNames: ['Jane Writer', 'Ann Other'] })
    const wrapper = mount(FollowingSettings, { global })
    await flushPromises()
    expect(wrapper.text()).toContain('2 authors, 1 series')
    await wrapper.get('[data-testid="follow-all-authors"]').trigger('click')
    await flushPromises()
    expect(mocks.followAllForReleases).toHaveBeenCalledWith('author', false)
    const dialog = wrapper.getComponent(ConfirmDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('description')).toContain('Jane Writer, Ann Other')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(mocks.followAllForReleases).toHaveBeenLastCalledWith('author', true)
    expect(dialog.props('open')).toBe(false)
  })

  it('switches auto-request for one series and unfollows one name', async () => {
    mocks.setFollowAutoRequest.mockResolvedValue({ ...saga, autoRequest: true })
    const wrapper = mount(FollowingSettings, { global })
    await flushPromises()
    const toggles = wrapper.findAll('[data-testid="follow-auto-request"]')
    expect(toggles).toHaveLength(1)
    await toggles[0]!.trigger('click')
    await flushPromises()
    expect(mocks.setFollowAutoRequest).toHaveBeenCalledWith(2, true)
    expect(toggles[0]!.attributes('aria-checked')).toBe('true')
    await wrapper.get('button[aria-label="Unfollow Jane Writer"]').trigger('click')
    await flushPromises()
    expect(mocks.unfollowForReleases).toHaveBeenCalledWith(3)
    expect(wrapper.findAll('[data-testid="follow-row"]')).toHaveLength(1)
  })
})

describe('Requested books', () => {
  const book: DiscoverRequestedBook = {
    title: 'Next',
    authors: ['Jane Writer'],
    seriesName: 'The Saga',
    seriesIndex: 4,
    coverUrl: null,
    requestedAt: '2026-12-20T12:00:00.000Z',
    requests: [
      { id: 31, mediaKind: 'ebook', status: 'pending', canCancel: true },
      { id: 32, mediaKind: 'audiobook', status: 'pending', canCancel: true },
    ],
  }
  const arrived: DiscoverRequestedBook = {
    ...book,
    title: 'Here',
    seriesName: null,
    seriesIndex: null,
    requests: [{ id: 40, mediaKind: 'ebook', status: 'available', canCancel: false }],
  }

  beforeEach(() => {
    mocks.getRequestedBooks.mockResolvedValue({ books: [book, arrived], total: 2 })
    mocks.cancelRequests.mockResolvedValue({ cancelled: [31, 32], failed: [] })
  })

  it('lists formats, series and status, and leads to Book Requests', async () => {
    const wrapper = mount(RequestedBooks, { global })
    await flushPromises()
    const rows = wrapper.findAll('[data-testid="requested-row"]')
    expect(rows[0]!.text()).toContain('The Saga #4')
    expect(rows[0]!.findAll('svg[role="img"]').map((icon) => icon.attributes('aria-label'))).toEqual(['Ebook', 'Audiobook'])
    expect(rows[1]!.find('button').exists()).toBe(false)
    expect(JSON.parse(wrapper.get('[data-testid="discover-all-requests"]').attributes('href')!)).toEqual({
      name: 'book-requests',
      query: { tab: 'mine' },
    })
  })

  it('cancels both formats of a book, and lists afresh when one could not be cancelled', async () => {
    const wrapper = mount(RequestedBooks, { global })
    await flushPromises()
    await wrapper.get('button[aria-label="Cancel the request for Next"]').trigger('click')
    await flushPromises()
    expect(mocks.cancelRequests).toHaveBeenCalledWith([31, 32])
    expect(wrapper.findAll('[data-testid="requested-row"]')).toHaveLength(1)
    expect(mocks.getRequestedBooks).toHaveBeenCalledTimes(1)
    wrapper.unmount()

    mocks.cancelRequests.mockResolvedValue({ cancelled: [31], failed: [32] })
    const again = mount(RequestedBooks, { global })
    await flushPromises()
    await again.get('button[aria-label="Cancel the request for Next"]').trigger('click')
    await flushPromises()
    expect(mocks.getRequestedBooks).toHaveBeenCalledTimes(3)
  })

  it('says when nothing was requested, and offers another try after a failure', async () => {
    mocks.getRequestedBooks.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ books: [], total: 0 })
    const wrapper = mount(RequestedBooks, { global })
    await flushPromises()
    await wrapper.get('[role="status"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('No requests in the last 30 days.')
  })
})
