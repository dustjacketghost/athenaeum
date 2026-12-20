import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser, BookDetail, CoverMedium } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { PROVIDER_ID_FIELDS } from '@/features/book/lib/provider-id-fields'
import EditMetadataTab from '../../EditMetadataTab.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: ref('en') }),
}))

vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<() => void>(), info: vi.fn<() => void>(), warning: vi.fn<() => void>(), error: vi.fn<() => void>() },
}))

vi.mock('@/lib/api', () => ({
  api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(),
  setOnAuthFailure: vi.fn<(callback: () => void) => void>(),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true }),
}))

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref<AuthUser>({ id: 7, settings: {} } as AuthUser) }) }))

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
    metadataScore: null,
    readStatus: null,
    audioMetadata: null,
    formatPriority: [],
    comicMetadata: null,
    customMetadata: [],
    lockedFields: [],
    collections: [],
    ...overrides,
  } as unknown as BookDetail
}

function json(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response
}

function patchCalls() {
  return vi.mocked(api).mock.calls.filter(([, init]) => init?.method === 'PATCH')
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

function mountTab(book: BookDetail, extraStubs: Record<string, unknown> = {}) {
  return mount(EditMetadataTab, {
    props: { book },
    global: {
      stubs: {
        ...extraStubs,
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
        Tooltip: { template: '<div><slot /></div>' },
        TooltipTrigger: { template: '<div><slot /></div>' },
        TooltipContent: { template: '<div><slot /></div>' },
      },
    },
  })
}

function saveButton(wrapper: ReturnType<typeof mountTab>) {
  return wrapper.findAll('button').find((button) => button.text().includes('common.save'))!
}

describe('EditMetadataTab Property sheet layout', () => {
  const { editMetadataLayout } = useDisplaySettings()

  beforeEach(() => {
    editMetadataLayout.value = 'sheet'
    panel.hasPending.value = false
    panel.busy.value = false
    panel.confirm.mockReset()
    panel.confirm.mockResolvedValue(true)
    vi.mocked(api).mockReset()
    vi.mocked(api).mockImplementation(async (url, init) => {
      if (init?.method === 'PATCH') return json({ book: makeBook(), write: null, libraryAutoWriteEnabled: false })
      if (String(url).includes('/metadata-fetch/providers')) return json([])
      return json({})
    })
  })

  afterEach(() => {
    editMetadataLayout.value = 'original'
  })

  it('shows the sheet in place of the columns and saves what is typed into it', async () => {
    const wrapper = mountTab(makeBook())
    await flushPromises()

    expect(wrapper.find('[data-testid="edit-metadata-sheet"]').exists()).toBe(true)
    expect(wrapper.find('[data-field="title"]').element.tagName).toBe('TEXTAREA')

    await wrapper.get('[data-field="title"]').setValue('Dune Messiah')
    await wrapper.get('[data-field="subtitle"] input').setValue('Book Two')
    await wrapper.get('[data-field="pageCount"] input').setValue('256')
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(JSON.parse(patchCalls()[0]![1]!.body as string).metadata).toEqual({ title: 'Dune Messiah', subtitle: 'Book Two', pageCount: 256 })
  })

  it('keeps the original columns when the setting is original', async () => {
    editMetadataLayout.value = 'original'
    const wrapper = mountTab(makeBook())
    await flushPromises()

    expect(wrapper.find('[data-testid="edit-metadata-sheet"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="sheet-row"]')).toHaveLength(0)
  })

  it('falls back to the sheet for "On the Details page" when the Details page has no layout to edit in', async () => {
    editMetadataLayout.value = 'details'
    const wrapper = mountTab(makeBook())
    await flushPromises()

    expect(wrapper.find('[data-testid="edit-metadata-sheet"]').exists()).toBe(true)
  })

  it('reads pending cover changes from the cover panel the sheet renders', async () => {
    const wrapper = mountTab(makeBook())
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()

    panel.hasPending.value = true
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('disables a locked field and shows its lock as pressed', async () => {
    const wrapper = mountTab(makeBook({ lockedFields: ['publisher'] }))
    await flushPromises()

    const row = wrapper.get('[data-testid="sheet-row"][data-field="publisher"]')
    expect(row.get('[data-testid="sheet-lock"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="sheet-row"][data-field="subtitle"] [data-testid="sheet-lock"]').attributes('aria-pressed')).toBe('false')
  })

  // An upstream update that adds a lockable field to the original columns fails here until the sheet shows it too.
  it('shows every lockable field the original layout shows, for a comic with an audiobook and every provider', async () => {
    vi.mocked(api).mockImplementation(async (url) => {
      if (String(url).includes('/metadata-fetch/providers')) return json(PROVIDER_ID_FIELDS.map(({ provider }) => ({ key: provider })))
      return json({})
    })
    const book = makeBook({ files: [makeFile(1, 'cbz', 'primary'), makeFile(2, 'm4b', 'content')] } as Partial<BookDetail>)

    editMetadataLayout.value = 'original'
    const original = mountTab(book, {
      MetadataFieldLabel: { props: ['field'], template: '<div :data-field="field"><slot name="action" /><slot /></div>' },
    })
    await flushPromises()
    const originalFields = new Set([
      ...original.findAll('[data-field]').map((node) => node.attributes('data-field')!),
      ...original.findAll('[id^="provider-id-"]').map((node) => node.attributes('id')!.replace('provider-id-', '')),
      'description',
    ])
    original.unmount()

    editMetadataLayout.value = 'sheet'
    const sheet = mountTab(book)
    await flushPromises()
    const sheetFields = new Set(sheet.findAll('[data-field]').map((node) => node.attributes('data-field')!))

    expect(originalFields.has('comicPencillers')).toBe(true)
    expect(originalFields.has('aladinId')).toBe(true)
    expect([...originalFields].filter((field) => !sheetFields.has(field))).toEqual([])
  })

  it('hides the sort title in both layouts', async () => {
    const book = makeBook({ title: 'The Dune', sortTitle: 'Dune, The', sortTitleSource: 'auto' } as Partial<BookDetail>)

    editMetadataLayout.value = 'original'
    const original = mountTab(book)
    await flushPromises()
    expect(original.text()).not.toContain('titleSorting.bookLabel')
    original.unmount()

    editMetadataLayout.value = 'sheet'
    const sheet = mountTab(book)
    await flushPromises()
    expect(sheet.find('[data-testid="sheet-sort-title"]').exists()).toBe(false)
    expect(sheet.text()).not.toContain('titleSorting.bookLabel')
  })
})
