import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import type { BookDetailsLayout, StorygraphBookRating } from '@bookorbit/types'
import { fetchStorygraphBookRating, linkStorygraphBookRating, refreshStorygraphBookRating } from '@/features/storygraph/api/storygraph-ratings.api'
import { cancelStorygraphPendingLink } from '@/features/storygraph/api/storygraph.api'
import BookDetailsAltLayout from '../BookDetailsAltLayout.vue'
import { provideBookDetailsLayout, type BookDetailsLayoutSources, type LayoutRatingBadge } from '../context'

enableAutoUnmount(afterEach)

const state = vi.hoisted(() => ({ editing: false }))

vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock('@/features/storygraph/api/storygraph-ratings.api', () => ({
  fetchStorygraphBookRating: vi.fn<(bookId: number) => Promise<StorygraphBookRating>>(),
  refreshStorygraphBookRating: vi.fn<(bookId: number) => Promise<StorygraphBookRating>>(),
  linkStorygraphBookRating: vi.fn<(bookId: number, input: string) => Promise<StorygraphBookRating>>(),
}))
vi.mock('@/features/storygraph/api/storygraph.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/storygraph/api/storygraph.api')>()),
  cancelStorygraphPendingLink: vi.fn<(bookId: number) => Promise<void>>(),
}))
vi.mock('../../tabs/sheet/edit-metadata-sheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../tabs/sheet/edit-metadata-sheet')>()),
  useEditMetadataSheetOptional: () => (state.editing ? {} : null),
}))

const mockFetch = vi.mocked(fetchStorygraphBookRating)
const URL = 'https://app.thestorygraph.com/books/abc-123'
const badge: LayoutRatingBadge = { key: 'storygraph', label: 'StoryGraph', fallback: 'ST', iconUrl: null, url: null, score: '4.3', tooltip: '' }

function rating(overrides: Partial<StorygraphBookRating> = {}): StorygraphBookRating {
  return { bookId: 1, available: true, storygraphBookId: 'abc-123', rating: 4.32, outcome: 'rated', checkedAt: null, pendingLink: null, ...overrides }
}

const onChanged = vi.fn<() => void>()

async function open(layout: BookDetailsLayout, rated: boolean) {
  const Host = {
    components: { BookDetailsAltLayout },
    setup() {
      provideBookDetailsLayout({
        book: reactive({ id: 1, files: [], formatPriority: [], metadataScore: null }),
        communityRatings: rated ? [{ provider: 'storygraph', rating: 4.32, ratingCount: null }] : [],
        communityRatingBadges: rated ? [badge] : [],
        providerLinks: [],
        providerIconErrors: reactive({}),
        openableFiles: [],
        filledCustomMetadata: [],
        resetHeldDevices: [],
        editingAddedDate: false,
        moreMenuOpen: ref(false),
        formatDate: () => '',
        formatAddedDateTime: () => '',
        handleStorygraphRatingChanged: onChanged,
      } as unknown as BookDetailsLayoutSources)
      return { layout }
    },
    template: '<BookDetailsAltLayout :layout="layout" />',
  }
  const wrapper = mount(Host, {
    attachTo: document.body,
    global: {
      stubs: {
        RouterLink: true,
        LayoutCover: true,
        LayoutEditions: true,
        LayoutFormatsCard: true,
        LayoutIdentity: true,
        LayoutRatingRow: true,
        LayoutReadingCard: true,
        LayoutReviewButton: true,
        LayoutShelf: true,
        LayoutSynopsis: true,
        EditColophon: true,
        EditCover: true,
        EditIdentity: true,
        EditMoreDetails: true,
        EditSynopsis: true,
        StoryGuideCard: true,
        SceneSkipCard: true,
        HardcoverBookSyncGridItem: true,
        StorygraphBookSyncGridItem: true,
        BookPeekButton: true,
        BookDownloadButton: true,
        Tooltip: { template: '<div><slot /></div>' },
        TooltipTrigger: { template: '<div><slot /></div>' },
        TooltipContent: true,
      },
    },
  })
  await flushPromises()
  return wrapper
}

const body = () => new DOMWrapper(document.body)

beforeEach(() => {
  vi.clearAllMocks()
  state.editing = false
})

describe.each(['spread', 'cinematic'] as const)('StoryGraph rating in the %s layout', (layout) => {
  it('links the badge to the book and leaves the rating out of the book facts', async () => {
    mockFetch.mockResolvedValue(rating())
    const wrapper = await open(layout, true)

    expect(wrapper.get('[data-test="layout-rated-site"]').attributes('href')).toBe(URL)
    expect(wrapper.get('[data-test="layout-colophon"]').text()).not.toContain('StoryGraph')
    expect(mockFetch).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-test="layout-more"]').trigger('click')
    await flushPromises()
    expect(body().find('[data-test="layout-storygraph-open"]').exists()).toBe(false)
  })

  it('checks and fixes a book with no rating from the more menu', async () => {
    mockFetch.mockResolvedValue(rating({ rating: null, outcome: 'failed' }))
    const wrapper = await open(layout, false)
    expect(wrapper.find('[data-test="layout-reviews"]').exists()).toBe(false)

    await wrapper.get('[data-test="layout-more"]').trigger('click')
    await flushPromises()
    expect(body().get('[data-test="layout-storygraph-open"]').attributes('href')).toBe(URL)
    expect(body().get('[data-test="layout-storygraph-status"]').text()).toBe('Could not check')

    vi.mocked(refreshStorygraphBookRating).mockRejectedValueOnce(new Error('StoryGraph refused'))
    await body().get('[data-test="layout-storygraph-check"]').trigger('click')
    await flushPromises()
    expect(body().get('[role="alert"]').text()).toBe('StoryGraph refused')

    vi.mocked(linkStorygraphBookRating).mockResolvedValueOnce(rating({ storygraphBookId: 'right' }))
    await body().get('[data-test="layout-storygraph-fix"]').trigger('click')
    await body().get('[data-test="layout-storygraph-link"]').setValue(` ${URL} `)
    await body().get('[data-test="layout-storygraph-link"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(linkStorygraphBookRating).toHaveBeenCalledWith(1, URL)
    expect(body().find('[data-test="layout-storygraph-link"]').exists()).toBe(false)
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('says a saved link is waiting without raising an alert, and forgets it', async () => {
    const pendingLink = { storygraphBookId: 'new', status: 'waiting' as const, savedAt: '2026-12-29T12:00:00.000Z' }
    mockFetch.mockResolvedValueOnce(rating({ pendingLink })).mockResolvedValue(rating())
    const wrapper = await open(layout, true)
    await wrapper.get('[data-test="layout-more"]').trigger('click')
    await flushPromises()
    expect(body().get('[data-test="layout-storygraph-menu"] [role="status"]').text()).toBe('New link saved, waiting for StoryGraph to answer')
    expect(body().find('[data-test="layout-storygraph-menu"] [role="alert"]').exists()).toBe(false)

    await body().get('[data-test="layout-storygraph-forget"]').trigger('click')
    await flushPromises()
    expect(cancelStorygraphPendingLink).toHaveBeenCalledWith(1)
    expect(body().find('[data-test="layout-storygraph-forget"]').exists()).toBe(false)
  })

  it('holds the rating controls back while the page is being edited', async () => {
    state.editing = true
    mockFetch.mockResolvedValue(rating())
    const wrapper = await open(layout, true)

    expect(wrapper.find('[data-test="layout-more"]').exists()).toBe(false)
  })
})
