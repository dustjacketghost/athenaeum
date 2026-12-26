import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import type { AuthorEnrichmentStatusEvent, BookMetadataFetchStatusEvent } from '@bookorbit/types'
import { activateI18nLocale } from '@/i18n'

const bookStatus = ref<BookMetadataFetchStatusEvent>(idleBookStatus())
const authorStatus = ref<AuthorEnrichmentStatusEvent>(idleAuthorStatus())
const subscribeBooks = vi.fn<() => void>()
const subscribeAuthors = vi.fn<() => void>()
const toastSuccess = vi.fn<(message: string) => void>()
const toastWarning = vi.fn<(message: string) => void>()
const toastError = vi.fn<(message: string) => void>()
const authorActions = {
  pause: vi.fn<() => Promise<void>>(),
  resume: vi.fn<() => Promise<void>>(),
  cancelPending: vi.fn<() => Promise<void>>(),
  retryFailed: vi.fn<() => Promise<{ requeued: number }>>(),
}
const authUser = ref({ id: 1 })

vi.mock('../composables/useBookMetadataFetchStatus', () => ({
  useBookMetadataFetchStatus: () => ({ status: bookStatus, subscribe: subscribeBooks }),
}))

vi.mock('@/features/settings/composables/useAuthorEnrichmentStatus', () => ({
  useAuthorEnrichmentStatus: () => ({ status: authorStatus, subscribe: subscribeAuthors }),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ isSuperuser: ref(true), hasPermission: () => true }),
}))

vi.mock('@/features/auth/composables/useAuth', () => ({
  useAuth: () => ({ user: authUser }),
}))

vi.mock('@/features/settings/composables/useAuthorEnrichmentActions', () => ({
  useAuthorEnrichmentActions: () => authorActions,
}))

vi.mock('vue-sonner', () => ({
  toast: { success: toastSuccess, warning: toastWarning, error: toastError },
}))

const { default: BookMetadataFetchWidget } = await import('./BookMetadataFetchWidget.vue')

enableAutoUnmount(afterEach)

function mountWidget(props: { hideBookCard?: boolean } = {}) {
  return mount(BookMetadataFetchWidget, {
    props,
    attachTo: document.body,
    global: {
      stubs: {
        transition: true,
        Tooltip: { template: '<div><slot /></div>' },
        TooltipTrigger: { template: '<div><slot /></div>' },
        TooltipContent: true,
        AuthorEnrichmentReportModal: true,
        BookMetadataFetchReportModal: true,
      },
    },
  })
}

type Widget = ReturnType<typeof mountWidget>

const pill = (wrapper: Widget, kind: 'authors' | 'books' = 'authors') => wrapper.find(`[data-testid="fetch-run-${kind}"]`)

async function pass(ms: number) {
  vi.advanceTimersByTime(ms)
  await nextTick()
}

function idleBookStatus(overrides: Partial<BookMetadataFetchStatusEvent> = {}): BookMetadataFetchStatusEvent {
  return {
    queued: 0,
    processing: 0,
    failed: 0,
    latestFailureAt: null,
    paused: false,
    sessionTotal: 0,
    sessionDone: 0,
    currentItemName: null,
    ...overrides,
  }
}

function idleAuthorStatus(overrides: Partial<AuthorEnrichmentStatusEvent> = {}): AuthorEnrichmentStatusEvent {
  return {
    queued: 0,
    processing: 0,
    rateLimited: 0,
    failed: 0,
    latestFailureAt: null,
    done: 0,
    total: 0,
    paused: false,
    sessionTotal: 0,
    sessionDone: 0,
    sessionFailed: 0,
    currentItemName: null,
    ...overrides,
  }
}

afterEach(() => vi.useRealTimers())

describe('BookMetadataFetchWidget', () => {
  beforeEach(() => {
    activateI18nLocale('en')
    vi.clearAllMocks()
    localStorage.clear()
    vi.useFakeTimers()
    authUser.value = { id: 1 }
    bookStatus.value = idleBookStatus()
    authorStatus.value = idleAuthorStatus()
  })

  it('subscribes to both status streams and stays hidden while idle', () => {
    const wrapper = mountWidget()

    expect(subscribeBooks).toHaveBeenCalledOnce()
    expect(subscribeAuthors).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid^="fetch-run-"]').exists()).toBe(false)
  })

  it('renders running author work above the mobile action bar with logical positioning', () => {
    authorStatus.value = idleAuthorStatus({ queued: 2, total: 2, sessionTotal: 2, currentItemName: 'Alice' })

    const wrapper = mountWidget()
    const container = wrapper.get('.fixed')

    expect(wrapper.text()).toContain('Enriching authors')
    expect(wrapper.text()).toContain('0 of 2')
    expect(container.classes()).toContain('bottom-[calc(6rem+env(safe-area-inset-bottom))]')
    expect(container.classes()).toContain('sm:bottom-6')
    expect(container.classes()).toContain('end-3')
    expect(container.classes()).toContain('sm:end-6')
  })

  it('shows terminal failures as finished and dismisses them without deleting the failure report', async () => {
    authorStatus.value = idleAuthorStatus({ failed: 152, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 152 })
    const wrapper = mountWidget()

    expect(wrapper.text()).toContain('Authors enriched')
    expect(wrapper.text()).toContain('152 failed')

    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')

    expect(wrapper.find('[data-testid^="fetch-run-"]').exists()).toBe(false)
    expect(authorStatus.value.failed).toBe(152)
  })

  it('keeps a dismissed terminal failure card hidden after the widget remounts', async () => {
    authorStatus.value = idleAuthorStatus({ failed: 2, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 2 })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')
    wrapper.unmount()

    const remounted = mountWidget()
    expect(remounted.find('[data-testid^="fetch-run-"]').exists()).toBe(false)
  })

  it('shows a new terminal failure set after an older one was dismissed', async () => {
    authorStatus.value = idleAuthorStatus({ failed: 2, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 2 })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')
    authorStatus.value = idleAuthorStatus({ failed: 2, latestFailureAt: '2026-08-05T11:00:00.000Z', total: 2 })
    await nextTick()

    expect(wrapper.text()).toContain('Authors enriched')
  })

  it('leaves the book card to a page that shows the queue itself, and still shows author work', () => {
    bookStatus.value = idleBookStatus({ queued: 4, sessionTotal: 4 })
    authorStatus.value = idleAuthorStatus({ queued: 2, total: 2, sessionTotal: 2 })
    const wrapper = mountWidget({ hideBookCard: true })

    expect(wrapper.text()).not.toContain('Fetching metadata')
    expect(wrapper.text()).toContain('Enriching authors')
  })

  it('keeps a dismissed card hidden for the current run and restores it for later work', async () => {
    authorStatus.value = idleAuthorStatus({ queued: 2, total: 2, sessionTotal: 2 })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')
    authorStatus.value = idleAuthorStatus({ processing: 1, total: 2, sessionTotal: 2, sessionDone: 1 })
    await nextTick()
    expect(wrapper.find('[data-testid^="fetch-run-"]').exists()).toBe(false)

    authorStatus.value = idleAuthorStatus({ failed: 1, total: 1 })
    await nextTick()
    authorStatus.value = idleAuthorStatus({ queued: 1, total: 2, sessionTotal: 1 })
    await nextTick()

    expect(wrapper.text()).toContain('Enriching authors')
  })

  it('hides itself a few seconds after a run starts, then shows the result when it ends', async () => {
    const wrapper = mountWidget()
    authorStatus.value = idleAuthorStatus({ queued: 40, total: 40, sessionTotal: 40 })
    await nextTick()
    expect(pill(wrapper).text()).toContain('Enriching authors')

    await pass(6000)
    expect(pill(wrapper).exists()).toBe(false)

    authorStatus.value = idleAuthorStatus({ processing: 1, total: 40, sessionTotal: 40, sessionDone: 39 })
    await nextTick()
    expect(pill(wrapper).exists()).toBe(false)

    authorStatus.value = idleAuthorStatus({
      failed: 152,
      latestFailureAt: '2026-08-05T10:00:00.000Z',
      sessionTotal: 40,
      sessionDone: 40,
      sessionFailed: 3,
    })
    await nextTick()
    authorStatus.value = idleAuthorStatus({ failed: 152, latestFailureAt: '2026-08-05T10:00:00.000Z' })
    await nextTick()
    expect(pill(wrapper).text()).toContain('Authors enriched')
    expect(pill(wrapper).text()).toContain('40 of 40')
    expect(pill(wrapper).text()).toContain('3 failed')

    await pass(6000)
    expect(pill(wrapper).exists()).toBe(false)
    expect(toastWarning).not.toHaveBeenCalled()

    wrapper.unmount()
    expect(pill(mountWidget()).exists()).toBe(false)
  })

  it('does not show for authors that are only waiting out a rate limit', async () => {
    const wrapper = mountWidget()
    authorStatus.value = idleAuthorStatus({ rateLimited: 2, failed: 26, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 28 })
    await nextTick()

    expect(pill(wrapper).exists()).toBe(false)
  })

  it('comes back when new authors join ones that were waiting out a rate limit, but not when a waiting one is retried', async () => {
    authorStatus.value = idleAuthorStatus({ rateLimited: 2, total: 2, sessionTotal: 2 })
    const wrapper = mountWidget()

    authorStatus.value = idleAuthorStatus({ rateLimited: 1, processing: 1, total: 2, sessionTotal: 2 })
    await nextTick()
    expect(pill(wrapper).exists()).toBe(false)

    authorStatus.value = idleAuthorStatus({ rateLimited: 2, total: 2, sessionTotal: 2 })
    await nextTick()
    authorStatus.value = idleAuthorStatus({ rateLimited: 2, queued: 5, total: 7, sessionTotal: 7 })
    await nextTick()
    expect(pill(wrapper).text()).toContain('Enriching authors')

    await pass(6000)
    expect(pill(wrapper).exists()).toBe(false)
  })

  it('shows and announces a later result even though older failures were dismissed', async () => {
    const olderFailures = { failed: 26, latestFailureAt: '2026-08-05T10:00:00.000Z' }
    authorStatus.value = idleAuthorStatus(olderFailures)
    const wrapper = mountWidget()
    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')

    authorStatus.value = idleAuthorStatus({ ...olderFailures, processing: 1, sessionTotal: 1 })
    await nextTick()
    expect(wrapper.get('[data-testid="run-announcement-authors"]').text()).toBe('')

    authorStatus.value = idleAuthorStatus({ ...olderFailures, sessionTotal: 1, sessionDone: 1 })
    await nextTick()
    expect(pill(wrapper).text()).toContain('1 of 1')
    expect(wrapper.get('[data-testid="run-announcement-authors"]').text()).toBe('Authors enriched, 1 of 1')

    await pass(6000)
    expect(pill(wrapper).exists()).toBe(false)
  })

  it('does not bring back the result of a run that was dismissed while it worked', async () => {
    authorStatus.value = idleAuthorStatus({ queued: 2, total: 2, sessionTotal: 2 })
    const wrapper = mountWidget()
    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')

    authorStatus.value = idleAuthorStatus({ sessionTotal: 2, sessionDone: 2 })
    await nextTick()
    expect(pill(wrapper).exists()).toBe(false)
  })

  it('shows the result of a book run where some books failed', async () => {
    bookStatus.value = idleBookStatus({ processing: 1, sessionTotal: 4, sessionDone: 3 })
    const wrapper = mountWidget()

    bookStatus.value = idleBookStatus({ failed: 1, latestFailureAt: '2026-08-05T10:00:00.000Z', sessionTotal: 4, sessionDone: 3 })
    await nextTick()
    expect(pill(wrapper, 'books').text()).toContain('3 of 4')
    expect(pill(wrapper, 'books').text()).toContain('1 failed')
  })

  it('stays while the mouse is on it', async () => {
    authorStatus.value = idleAuthorStatus({ queued: 2, total: 2, sessionTotal: 2 })
    const wrapper = mountWidget()

    await pill(wrapper).trigger('pointerenter', { pointerType: 'mouse' })
    await pass(20000)
    expect(pill(wrapper).exists()).toBe(true)

    await pill(wrapper).trigger('pointerleave')
    await pass(6000)
    expect(pill(wrapper).exists()).toBe(false)
  })

  it('opens into a card that stays, and pauses and cancels from there', async () => {
    authorStatus.value = idleAuthorStatus({ queued: 28, total: 40, sessionTotal: 40, sessionDone: 12, currentItemName: 'Claudia Gray' })
    const wrapper = mountWidget()

    await wrapper.get('[data-testid="fetch-run-open"]').trigger('click')
    await pass(20000)
    expect(pill(wrapper).text()).toContain('28 remaining')
    expect(pill(wrapper).text()).toContain('Claudia Gray')

    await wrapper.get('button[aria-label="Pause"]').trigger('click')
    expect(authorActions.pause).toHaveBeenCalledOnce()
    await flushPromises()

    await wrapper.get('button[aria-label="Cancel queued"]').trigger('click')
    expect(authorActions.cancelPending).not.toHaveBeenCalled()
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Confirm cancel')!
      .trigger('click')
    expect(authorActions.cancelPending).toHaveBeenCalledOnce()
  })

  it('opens the failed list from the card', async () => {
    authorStatus.value = idleAuthorStatus({ failed: 26, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 26 })
    const wrapper = mountWidget()

    await wrapper.get('[data-testid="fetch-run-open"]').trigger('click')
    await wrapper.get('button[aria-label="View 26 failed"]').trigger('click')

    expect(wrapper.findComponent({ name: 'AuthorEnrichmentReportModal' }).exists()).toBe(true)
    expect(pill(wrapper).exists()).toBe(false)
  })

  it('keeps the plain message for a book run that ends on the page showing its queue', async () => {
    bookStatus.value = idleBookStatus({ processing: 1, sessionTotal: 4, sessionDone: 3 })
    const wrapper = mountWidget({ hideBookCard: true })

    bookStatus.value = idleBookStatus({ sessionTotal: 4, sessionDone: 4 })
    await nextTick()

    expect(toastSuccess).toHaveBeenCalledExactlyOnceWith('Metadata fetch complete - 4 books updated')
    expect(pill(wrapper, 'books').exists()).toBe(false)
  })

  it('also makes retained book metadata failures dismissible', async () => {
    bookStatus.value = idleBookStatus({ failed: 3, latestFailureAt: '2026-08-05T10:00:00.000Z' })
    const wrapper = mountWidget()

    expect(wrapper.text()).toContain('Metadata fetched')
    await wrapper.get('button[aria-label="Dismiss metadata fetch status"]').trigger('click')

    expect(wrapper.find('[data-testid^="fetch-run-"]').exists()).toBe(false)
    expect(bookStatus.value.failed).toBe(3)
  })

  it('keeps a dismissed book metadata failure card hidden after the widget remounts', async () => {
    bookStatus.value = idleBookStatus({ failed: 3, latestFailureAt: '2026-08-05T10:00:00.000Z' })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss metadata fetch status"]').trigger('click')
    wrapper.unmount()

    const remounted = mountWidget()
    expect(remounted.find('[data-testid^="fetch-run-"]').exists()).toBe(false)
  })

  it('shows a new book metadata failure set after an older one was dismissed', async () => {
    bookStatus.value = idleBookStatus({ failed: 3, latestFailureAt: '2026-08-05T10:00:00.000Z' })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss metadata fetch status"]').trigger('click')
    bookStatus.value = idleBookStatus({ failed: 3, latestFailureAt: '2026-08-05T11:00:00.000Z' })
    await nextTick()

    expect(wrapper.text()).toContain('Metadata fetched')
  })

  it('does not let a dismissed author card hide retained book metadata failures', async () => {
    authorStatus.value = idleAuthorStatus({ failed: 3, latestFailureAt: '2026-08-05T10:00:00.000Z', total: 3 })
    const wrapper = mountWidget()

    await wrapper.get('button[aria-label="Dismiss author enrichment status"]').trigger('click')
    bookStatus.value = idleBookStatus({ failed: 3, latestFailureAt: '2026-08-05T10:00:00.000Z' })
    await nextTick()

    expect(wrapper.text()).toContain('Metadata fetched')
  })
})
