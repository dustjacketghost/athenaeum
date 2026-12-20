import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser, BookDetail, CoverMedium } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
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

function mountTab(book: BookDetail) {
  return mount(EditMetadataTab, {
    props: { book },
    global: {
      stubs: {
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
  it('shows every lockable field the original layout shows', () => {
    const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
    const original = read('../../EditMetadataTab.vue')
    const sheet = read('../EditMetadataSheet.vue')
    const originalTemplate = original.slice(original.indexOf('<template>'))
    // Hidden from the editor on purpose in the fork.
    const notInSheet = new Set(['rating'])
    const fields = [...originalTemplate.matchAll(/\sfield="([A-Za-z0-9]+)"/g)].map((match) => match[1]!).filter((field) => !notInSheet.has(field))

    expect(fields.length).toBeGreaterThan(20)
    for (const field of new Set(fields)) {
      expect(sheet, `missing ${field}`).toMatch(new RegExp(`(field="${field}"|isLocked\\('${field}'\\))`))
    }
  })
})
