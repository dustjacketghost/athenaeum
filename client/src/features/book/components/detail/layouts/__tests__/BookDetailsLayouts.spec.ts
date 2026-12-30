import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookDetail } from '@bookorbit/types'
import DetailsTab from '@/features/book/components/detail/tabs/DetailsTab.vue'
import { currentRatingScale } from '@/features/book/lib/rating-scale'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { api } from '@/lib/api'

enableAutoUnmount(afterEach)

const cawpileSetting = vi.hoisted(() => ({ enabled: false }))
vi.mock('@/features/book/composables/useCawpileSetting', async () => {
  const { computed } = await import('vue')
  return { useCawpileSetting: () => ({ enabled: computed(() => cawpileSetting.enabled) }) }
})
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({
      push: vi.fn<(...args: unknown[]) => unknown>(),
      replace: vi.fn<(...args: unknown[]) => unknown>(),
    }),
  }
})
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => false, isDemoRestrictedAccount: { value: false } }),
}))
vi.mock('@/lib/api', () => ({
  api: vi.fn<(...args: unknown[]) => Promise<{ ok: boolean; json: () => Promise<Record<string, never>> }>>(async () => ({
    ok: false,
    json: async () => ({}),
  })),
  setOnAuthFailure: vi.fn<(callback: () => void) => void>(),
}))
vi.mock('@/features/book/composables/useCoverVersions', () => ({
  useCoverVersions: () => ({ coverUrl: () => '/cover.jpg', bumpVersion: vi.fn<(...args: unknown[]) => void>() }),
}))

const globalStubs = {
  stubs: {
    RouterLink: { props: ['to'], template: '<a><slot /></a>' },
    Tooltip: { template: '<div><slot /></div>' },
    TooltipTrigger: { template: '<div><slot /></div>' },
    TooltipContent: { template: '<div><slot /></div>' },
    BookCoverLightbox: true,
    AddToCollectionSheet: true,
    MoveToLibrarySheet: true,
    SendBookDialog: true,
    DeleteBookDialog: true,
    ResetReadingStateDialog: true,
    DiscoverRow: true,
    StoryGuideCard: true,
    SceneSkipCard: true,
    HardcoverBookSyncGridItem: true,
    StorygraphBookSyncGridItem: true,
  },
}

function makeBook(overrides: Partial<BookDetail> = {}): BookDetail {
  return {
    id: 1,
    libraryId: 1,
    libraryName: 'Test Library',
    addedAt: '2024-01-01T00:00:00.000Z',
    updatedAt: null,
    status: 'present',
    title: 'Test Book',
    subtitle: null,
    description: null,
    isbn10: null,
    isbn13: null,
    publisher: null,
    publishedDate: null,
    publishedYear: null,
    language: null,
    pageCount: null,
    seriesName: null,
    seriesIndex: null,
    rating: null,
    personalNote: null,
    personalNoteUpdatedAt: null,
    communityRatings: [],
    coverSource: null,
    coverMedia: [],
    covers: { ebook: null, audio: null },
    coverVersion: 'legacy:2024-01-01T00:00:00.000Z',
    hardcoverEditionId: null,
    providerIds: {},
    authors: [],
    genres: [],
    tags: [],
    files: [],
    folderPath: '/books',
    lastWrittenAt: null,
    metadataScore: null,
    readStatus: null,
    audioMetadata: null,
    readAloudSync: {
      mode: 'auto',
      state: 'unavailable',
      unavailableReason: 'no_media_overlay_epub',
      overlayFileId: null,
      audioDurationSeconds: null,
      overlayDurationSeconds: null,
      durationDifferenceSeconds: null,
      durationDifferenceRatio: null,
      koreaderDownloadAvailable: false,
    },
    formatPriority: [],
    comicMetadata: null,
    customMetadata: [],
    lockedFields: [],
    collections: [],
    ...overrides,
  }
}

function makeApiResponse(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as Response
}

const { bookDetailsLayout } = useDisplaySettings()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cawpileSetting.enabled = false
  bookDetailsLayout.value = 'original'
})

describe('Book details layouts', () => {
  it('keeps the original page by default', () => {
    const wrapper = mount(DetailsTab, { props: { book: makeBook() }, global: globalStubs })

    expect(wrapper.find('[data-test="details-layout"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="details-layout-spread"]').exists()).toBe(false)
  })

  it.each([
    ['spread', 'details-layout-spread'],
    ['cinematic', 'details-layout-cinematic'],
  ] as const)('draws the %s layout in place of the original', (layout, testId) => {
    bookDetailsLayout.value = layout
    const wrapper = mount(DetailsTab, { props: { book: makeBook({ title: 'Ten Things' }) }, global: globalStubs })

    expect(wrapper.find('[data-test="details-layout"]').exists()).toBe(false)
    expect(wrapper.find(`[data-test="${testId}"]`).exists()).toBe(true)
    expect(wrapper.get('h1').text()).toBe('Ten Things')
  })

  it.each(['original', 'spread', 'cinematic'] as const)('shows the story guide and scene skip cards in the %s layout', (layout) => {
    bookDetailsLayout.value = layout
    const wrapper = mount(DetailsTab, { props: { book: makeBook({ id: 7 }) }, global: globalStubs })

    expect(wrapper.findComponent({ name: 'StoryGuideCard' }).props('bookId')).toBe(7)
    expect(wrapper.findComponent({ name: 'SceneSkipCard' }).props('bookId')).toBe(7)
  })

  it.each([
    ['original', 2],
    ['spread', 1],
    ['cinematic', 1],
  ] as const)('starts the CAWPILE card folded on the exact score in the %s layout', async (layout, count) => {
    cawpileSetting.enabled = true
    bookDetailsLayout.value = layout
    const cawpile = { variant: 'fiction' as const, scores: { c: 9, a: 8, w: 9, p: 7, i: 8, l: 7, e: 10 }, score: 8.3 }
    const wrapper = mount(DetailsTab, { props: { book: makeBook({ rating: 4, cawpile }) }, global: globalStubs })

    const summaries = wrapper.findAll('[data-cawpile-summary]')
    expect(summaries).toHaveLength(count)
    for (const summary of summaries) expect(summary.text()).toContain('8.3')
    expect(wrapper.find('[data-cawpile-panel]').exists()).toBe(false)

    await summaries[0]!.trigger('click')
    expect(wrapper.findAll('[data-cawpile-score]')).toHaveLength(7)

    await wrapper.setProps({ book: makeBook({ id: 2, rating: 4, cawpile }) })
    expect(wrapper.find('[data-cawpile-panel]').exists()).toBe(false)
  })

  it.each(['spread', 'cinematic'] as const)('shows sync from saved timings, with no read-aloud EPUB, in the %s layout', (layout) => {
    bookDetailsLayout.value = layout
    const readAloudSync = { ...makeBook().readAloudSync, state: 'enabled' as const, unavailableReason: null, source: 'alignment' as const }
    const wrapper = mount(DetailsTab, { props: { book: makeBook({ readAloudSync }) }, global: globalStubs })

    expect(wrapper.get('[data-test="read-aloud-sync-trigger"]').text()).toBe('Synced')
  })

  it('averages the rated sites and moves sites with no rating to the more menu', async () => {
    bookDetailsLayout.value = 'spread'
    const wrapper = mount(DetailsTab, {
      props: {
        book: makeBook({
          providerIds: { goodreads: '1', amazon: 'B0', librofm: '9781234567890' },
          communityRatings: [
            { provider: 'goodreads', rating: 4.0, ratingCount: 10 },
            { provider: 'amazon', rating: 4.6, ratingCount: 20 },
            { provider: 'librofm', rating: 0, ratingCount: 0 },
          ] as BookDetail['communityRatings'],
        }),
      },
      global: globalStubs,
      attachTo: document.body,
    })

    expect(wrapper.get('[data-test="layout-average"]').text()).toBe('4.3/5')
    currentRatingScale.value = 'ten'
    await flushPromises()
    expect(wrapper.get('[data-test="layout-average"]').text()).toBe('8.6/10')
    expect(wrapper.findAll('[data-test="layout-rated-site"]').map((site) => site.text())).toEqual(['8', '9.2'])
    currentRatingScale.value = 'five'
    expect(wrapper.text()).toContain('average of 2 sites')
    expect(wrapper.findAll('[data-test="layout-rated-site"]')).toHaveLength(2)

    await wrapper.get('[data-test="layout-more"]').trigger('click')
    await flushPromises()
    const unrated = new DOMWrapper(document.body).findAll('[data-test="layout-unrated-link"]')
    expect(unrated.map((link) => link.text())).toEqual(['Open in Libro.fm'])
  })

  it('folds a long genre and tag line and opens it in place', async () => {
    bookDetailsLayout.value = 'cinematic'
    const wrapper = mount(DetailsTab, {
      props: { book: makeBook({ genres: ['Romance'], tags: ['Found Family', 'Cozy', 'Witty', 'Slow Burn', 'Humor', 'London', 'Grumpy Sunshine'] }) },
      global: globalStubs,
    })

    expect(wrapper.findAll('[data-test="layout-genre"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-test="layout-tag"]')).toHaveLength(5)
    const toggle = wrapper.get('[data-test="layout-taxonomy-toggle"]')
    expect(toggle.text()).toBe('+2 more')

    await toggle.trigger('click')
    expect(wrapper.findAll('[data-test="layout-tag"]')).toHaveLength(7)
  })

  it('saves a review written from the layout through the personal note endpoint', async () => {
    bookDetailsLayout.value = 'spread'
    const updated = makeBook({ personalNote: 'Loved it.', personalNoteUpdatedAt: '2026-07-06T12:00:00.000Z' })
    let request: RequestInit | undefined
    vi.mocked(api).mockImplementation(async (input, init) => {
      if (input === '/api/v1/books/1/personal-note') {
        request = init
        return makeApiResponse(updated)
      }
      return makeApiResponse({}, false)
    })

    const wrapper = mount(DetailsTab, { props: { book: makeBook() }, global: globalStubs, attachTo: document.body })
    await flushPromises()

    await wrapper.get('[data-test="layout-review-open"]').trigger('click')
    await flushPromises()
    const body = new DOMWrapper(document.body)
    await body.get('textarea').setValue('Loved it.')
    await body.get('[data-test="layout-review-save"]').trigger('click')
    await flushPromises()

    expect(request?.body).toBe(JSON.stringify({ note: 'Loved it.' }))
    expect(wrapper.emitted('saved')?.[0]).toEqual([updated])
  })
})
