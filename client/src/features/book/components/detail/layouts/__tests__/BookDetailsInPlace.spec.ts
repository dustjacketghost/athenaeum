import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser, BookDetail, CoverMedium } from '@bookorbit/types'
import DetailsTab from '@/features/book/components/detail/tabs/DetailsTab.vue'
import EditMetadataTab from '@/features/book/components/detail/tabs/EditMetadataTab.vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { PROVIDER_ID_FIELDS } from '@/features/book/lib/provider-id-fields'
import { api } from '@/lib/api'

enableAutoUnmount(afterEach)

const push = vi.hoisted(() => vi.fn<(...args: unknown[]) => unknown>())

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push, replace: vi.fn<(...args: unknown[]) => unknown>() }) }
})
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, te: () => false, locale: ref('en') }),
}))
vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<() => void>(), info: vi.fn<() => void>(), warning: vi.fn<() => void>(), error: vi.fn<() => void>() },
}))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true, isSuperuser: { value: true }, isDemoRestrictedAccount: { value: false } }),
}))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref<AuthUser>({ id: 7, settings: {} } as AuthUser) }) }))
vi.mock('@/lib/api', () => ({
  api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(),
  setOnAuthFailure: vi.fn<(callback: () => void) => void>(),
}))
vi.mock('@/features/book/composables/useCoverVersions', () => ({
  useCoverVersions: () => ({ coverUrl: () => '/cover.jpg', bumpVersion: vi.fn<(...args: unknown[]) => void>() }),
}))

const panel = {
  hasPending: ref(false),
  pendingMedia: ref<(CoverMedium | null)[]>([]),
  busy: ref(false),
  confirm: vi.fn<(media?: (CoverMedium | null)[]) => Promise<boolean>>(),
  setUrl: vi.fn<(url: string) => void>(),
  reset: vi.fn<() => void>(),
}

const CoverEditorPanelStub = defineComponent({
  name: 'CoverEditorPanel',
  props: ['book', 'lockedFields', 'disabled'],
  emits: ['coverChanged', 'toggleLock'],
  setup(_props, { expose }) {
    expose(panel)
    return {}
  },
  template: '<div data-test="cover-panel" />',
})

const stubs = {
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
  HardcoverBookSyncGridItem: true,
  StorygraphBookSyncGridItem: true,
  CoverEditorPanel: CoverEditorPanelStub,
  MetadataSearchDrawer: true,
  MetadataSourceCard: true,
  IsbnCandidatesPopover: true,
  RichDescriptionEditor: true,
  SeriesMembershipEditor: true,
  ChipInput: true,
  InputWithSuggestions: true,
  TaxonomyPicker: true,
  AgeGroupPicker: true,
  WriteAndRenameResultPanel: true,
}

function makeBook(overrides: Partial<BookDetail> = {}): BookDetail {
  return {
    id: 7,
    libraryId: 1,
    libraryName: 'Library',
    addedAt: '2024-01-01T00:00:00.000Z',
    updatedAt: null,
    status: 'present',
    title: 'Dune',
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
    seriesMemberships: [],
    rating: null,
    personalNote: null,
    personalNoteUpdatedAt: null,
    communityRatings: [],
    coverSource: 'extracted',
    coverMedia: ['ebook'],
    covers: { ebook: null, audio: null },
    coverVersion: 'v',
    providerIds: {},
    authors: [],
    narrators: [],
    genres: [],
    tags: [],
    files: [],
    folderPath: '/books/Dune',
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
  } as unknown as BookDetail
}

function makeFile(id: number, format: string, role: string) {
  return {
    id,
    format,
    role,
    sizeBytes: 1,
    absolutePath: `/books/Dune/Dune.${format}`,
    createdAt: '2024-01-01T00:00:00.000Z',
    filename: `Dune.${format}`,
    durationSeconds: null,
  }
}

function json(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response
}

function mountDetails(book: BookDetail, editing: boolean) {
  return mount(DetailsTab, { props: { book, editing }, global: { stubs } })
}

const { editMetadataLayout, bookDetailsLayout } = useDisplaySettings()

beforeEach(() => {
  editMetadataLayout.value = 'details'
  bookDetailsLayout.value = 'spread'
  push.mockReset()
  panel.hasPending.value = false
  panel.confirm.mockReset()
  panel.confirm.mockResolvedValue(true)
  vi.mocked(api).mockReset()
  vi.mocked(api).mockImplementation(async (url, init) => {
    if (init?.method === 'PATCH') return json({ book: makeBook(), write: null, libraryAutoWriteEnabled: false })
    if (String(url).includes('/metadata-fetch/providers')) return json([])
    return json({})
  })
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
  editMetadataLayout.value = 'original'
  bookDetailsLayout.value = 'original'
})

describe('Editing on the Details page', () => {
  it('reads as usual until the Editing switch is turned on, which opens the edit route', async () => {
    const wrapper = mountDetails(makeBook({ title: 'Ten Things' }), false)
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Ten Things')
    expect(wrapper.find('[data-test="layout-identity-editing"]').exists()).toBe(false)

    await wrapper.get('[data-testid="details-editing-switch"] button').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'book-detail', params: { bookId: 7 }, query: { tab: 'edit' } })
  })

  it('offers the Editing switch in the original layout only when editing on the Details page', async () => {
    bookDetailsLayout.value = 'original'
    const wrapper = mountDetails(makeBook(), false)
    await flushPromises()

    expect(wrapper.find('[data-test="details-layout"]').exists()).toBe(true)
    await wrapper.get('[data-testid="details-editing-switch"] button').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'book-detail', params: { bookId: 7 }, query: { tab: 'edit' } })

    editMetadataLayout.value = 'sheet'
    await flushPromises()
    expect(wrapper.find('[data-testid="details-editing-switch"]').exists()).toBe(false)
  })

  it.each(['original', 'sheet'] as const)('opens the %s Edit Metadata layout as a whole page from the Editing switch', async (editLayout) => {
    editMetadataLayout.value = editLayout
    const reading = mountDetails(makeBook(), false)
    await flushPromises()
    expect(reading.find('[data-testid="details-editing-switch"]').exists()).toBe(true)
    reading.unmount()

    const wrapper = mountDetails(makeBook(), true)
    await flushPromises()

    expect(wrapper.find('[data-testid="details-editing-switch"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="details-layout-spread"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="layout-identity-editing"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="edit-metadata-sheet"]').exists()).toBe(editLayout === 'sheet')
  })

  it.each(['original', 'spread', 'cinematic'] as const)('edits the %s layout in place and saves what is typed', async (layout) => {
    bookDetailsLayout.value = layout
    const wrapper = mountDetails(makeBook(), true)
    await flushPromises()

    expect(wrapper.find(`[data-test="details-layout-${layout}"]`).exists()).toBe(true)
    expect(wrapper.find('[data-test="layout-more-details"]').exists()).toBe(true)

    await wrapper.get('[data-field="title"] textarea').setValue('Dune Messiah')
    await wrapper.get('[data-field="subtitle"] input').setValue('Book Two')
    await wrapper.get('[data-field="pageCount"] input').setValue('256')
    await wrapper
      .findAll('button')
      .find((button) => button.text().includes('common.save'))!
      .trigger('click')
    await flushPromises()

    const patch = vi.mocked(api).mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(patch[1]!.body as string).metadata).toEqual({ title: 'Dune Messiah', subtitle: 'Book Two', pageCount: 256 })
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  // An upstream update that adds a lockable field to the original columns fails here until editing in place shows it too.
  it.each(['original', 'spread', 'cinematic'] as const)(
    'shows every lockable field the original Edit Metadata layout shows, in the %s layout',
    async (layout) => {
      vi.mocked(api).mockImplementation(async (url) => {
        if (String(url).includes('/metadata-fetch/providers')) return json(PROVIDER_ID_FIELDS.map(({ provider }) => ({ key: provider })))
        return json({})
      })
      const book = makeBook({ files: [makeFile(1, 'cbz', 'primary'), makeFile(2, 'm4b', 'content')] } as Partial<BookDetail>)

      editMetadataLayout.value = 'original'
      const original = mount(EditMetadataTab, {
        props: { book },
        global: {
          stubs: { ...stubs, MetadataFieldLabel: { props: ['field'], template: '<div :data-field="field"><slot name="action" /><slot /></div>' } },
        },
      })
      await flushPromises()
      const originalFields = new Set([
        ...original.findAll('[data-field]').map((node) => node.attributes('data-field')!),
        ...original.findAll('[id^="provider-id-"]').map((node) => node.attributes('id')!.replace('provider-id-', '')),
        'description',
      ])
      original.unmount()

      editMetadataLayout.value = 'details'
      bookDetailsLayout.value = layout
      const inPlace = mountDetails(book, true)
      await flushPromises()
      const inPlaceFields = new Set(inPlace.findAll('[data-field]').map((node) => node.attributes('data-field')!))

      expect(originalFields.has('comicPencillers')).toBe(true)
      expect([...originalFields].filter((field) => !inPlaceFields.has(field))).toEqual([])
    },
  )

  it.each(['sheet', 'details'] as const)(
    'shows comic fields on an EPUB only when the book has comic details, in the %s layout',
    async (editLayout) => {
      editMetadataLayout.value = editLayout
      const files = [makeFile(1, 'epub', 'primary')]
      const wrapper = mountDetails(makeBook({ files, comicMetadata: { issueNumber: '7' } } as Partial<BookDetail>), true)
      await flushPromises()
      expect(wrapper.get<HTMLInputElement>('[data-field="comicIssueNumber"] input').element.value).toBe('7')
      wrapper.unmount()

      const plain = mountDetails(makeBook({ files } as Partial<BookDetail>), true)
      await flushPromises()
      expect(plain.find('[data-field="comicIssueNumber"]').exists()).toBe(false)
    },
  )
})
