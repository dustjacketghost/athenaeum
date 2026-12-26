import { describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import type { BookDockFile, BookDockFilingProgress } from '@bookorbit/types'
import { dropOf, folderEntry } from '@/lib/__tests__/helpers/epub-folder'
import { PackagedEpub } from '@/lib/packaged-epub'
import BookDockView from '../BookDockView.vue'

const { route, replaceMock, access } = vi.hoisted(() => ({
  access: { manager: false },
  route: { query: {} as Record<string, string> },
  replaceMock: vi.fn<(location: { query: Record<string, string> }) => Promise<void>>(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace: replaceMock }),
}))

const fictionTarget = { dockId: 7, libraryId: 3, libraryName: 'Fiction', allowedFormats: ['epub'] }

const titleRowStub = { PageTitleRow: { template: '<div><slot name="actions" /></div>' } }
const defaultUpload = vi.hoisted(() => ({ target: undefined as unknown }))

vi.mock('@/features/book-dock/composables/useLibraryDocks', () => ({
  useLibraryDocks: () => ({
    docks: ref([{ ...fictionTarget, enabled: true, entry: null }]),
    admin: ref({
      librariesPath: '/dock/_libraries',
      libraries: [],
      unrecognisedFolders: [{ name: 'old', matchesLibraryId: null }],
      strayFiles: [],
      strayFilesTruncated: false,
      librariesFolderIsBook: false,
    }),
    filing: ref(new Map()),
    refreshDocks: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    refreshFiling: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    dockById: (id: number) => (id === 7 ? { ...fictionTarget, enabled: true, entry: null } : undefined),
    uploadTargetFor: (id: number) => (id === 7 ? fictionTarget : undefined),
    defaultUploadTarget: () => defaultUpload.target,
  }),
}))

const apiMock = vi.fn<(url: string) => Promise<Response>>(
  async (_url: string) =>
    ({
      ok: true,
      json: async () => ({ items: [], total: 7000, page: 1, size: 20 }),
    }) as Response,
)

vi.mock('@/lib/api', () => ({ api: (url: string) => apiMock(url) }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ isDemoRestrictedAccount: ref(false), hasPermission: () => access.manager }),
}))
const onBookDockChangeMock = vi.fn<(listener: () => void) => () => void>(() => vi.fn<() => void>())
vi.mock('@/features/book-dock/composables/useBookDockSummary', () => ({
  useBookDockSummary: () => ({
    summary: ref({ total: 7000, paused: false }),
    fetchSummary: vi.fn<() => void>(),
    subscribe: vi.fn<() => void>(),
    onBookDockChange: onBookDockChangeMock,
    socketConnected: ref(true),
  }),
}))
const fetchStatisticsMock = vi.fn<() => void>()
const statisticsState = vi.hoisted(() => ({ value: null as unknown }))
const statisticsRef = vi.hoisted(() => ({ value: null as { value: unknown } | null }))
vi.mock('@/features/book-dock/composables/useBookDockStatistics', async () => {
  const { ref: vueRef } = await import('vue')
  return {
    useBookDockStatistics: () => {
      const statistics = vueRef(statisticsState.value)
      statisticsRef.value = statistics
      return { statistics, fetchStatistics: fetchStatisticsMock }
    },
  }
})
const { addFilesMock } = vi.hoisted(() => ({ addFilesMock: vi.fn<(files: FileList | File[], target?: unknown) => void>() }))

vi.mock('@/features/book-dock/composables/useBookDockUpload', () => ({
  useBookDockUpload: () => ({ addFiles: addFilesMock, isUploading: ref(false) }),
  SUPPORTED_FORMATS: ['epub'],
  SUPPORTED_FORMATS_ACCEPT: '.epub',
}))
const filingsState = vi.hoisted(() => ({ list: null as unknown as { value: BookDockFilingProgress[] } }))
const dismissFilingMock = vi.fn<(runId: string) => void>()
const stopFilingMock = vi.fn<(runId: string) => Promise<boolean>>().mockResolvedValue(true)
vi.mock('@/features/book-dock/composables/useBookDockFilings', async () => {
  const { ref: vueRef } = await import('vue')
  filingsState.list = vueRef<BookDockFilingProgress[]>([])
  return {
    useBookDockFilings: () => ({
      filings: filingsState.list,
      follow: vi.fn<() => void>(),
      stop: stopFilingMock,
      dismiss: dismissFilingMock,
    }),
  }
})
vi.mock('@/features/book-dock/composables/useBookDockConflicts', () => ({
  useBookDockConflicts: () => ({ conflicts: ref([]), scheduleConflicts: vi.fn<() => void>(), cancelConflicts: vi.fn<() => void>() }),
}))

describe('BookDockView pagination', () => {
  it('keeps a 7000-file dock navigable without rendering hundreds of buttons', async () => {
    const wrapper = shallowMount(BookDockView, { global: { stubs: { PaginationNav: false } } })
    await vi.waitFor(() => expect(wrapper.findAll('nav button')).toHaveLength(6))

    expect(
      wrapper
        .findAll('nav button')
        .map((button) => button.text())
        .filter(Boolean),
    ).toEqual(['1', '2', '349', '350'])
    expect(wrapper.get('[aria-current="page"]').text()).toBe('1')
    expect(String(apiMock.mock.calls[0]?.[0])).toContain('limit=20')

    await wrapper.get('[aria-label="Go to page 350"]').trigger('click')
    await vi.waitFor(() => expect(String(apiMock.mock.calls.at(-1)?.[0])).toContain('page=350'))
    expect(wrapper.get('[aria-current="page"]').text()).toBe('350')
    wrapper.unmount()
  })
})

describe('BookDockView uploads', () => {
  it('shows the upload failures panel on the page', () => {
    const wrapper = shallowMount(BookDockView)

    expect(wrapper.findComponent({ name: 'BookDockUploadFailures' }).exists()).toBe(true)
    wrapper.unmount()
  })

  it('hands every dropped file to the uploader, including ones it will refuse, so the refusal is reported', async () => {
    addFilesMock.mockClear()
    const wrapper = shallowMount(BookDockView)
    const files = [new File(['x'], 'dune.epub'), new File(['x'], 'notes.docx')]

    await wrapper.get('main').trigger('drop', { dataTransfer: { files } })

    expect(addFilesMock).toHaveBeenCalledTimes(1)
    expect([...addFilesMock.mock.calls[0]![0]].map((file) => file.name)).toEqual(['dune.epub', 'notes.docx'])
    wrapper.unmount()
  })

  it('hands a dropped EPUB folder over as a book, beside the files dropped with it', async () => {
    addFilesMock.mockClear()
    const wrapper = shallowMount(BookDockView)

    await wrapper.get('main').trigger('drop', { dataTransfer: dropOf(folderEntry('Dune.epub'), new File(['x'], 'Emma.epub')) })

    expect([...addFilesMock.mock.calls[0]![0]].map((file) => [file.name, file instanceof PackagedEpub])).toEqual([
      ['Dune.epub', true],
      ['Emma.epub', false],
    ])
    wrapper.unmount()
  })

  it('takes the .zip a file picker makes of an EPUB folder as that book', async () => {
    addFilesMock.mockClear()
    const wrapper = shallowMount(BookDockView)
    const input = wrapper.get('main input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'Dune.epub.zip')] })
    Object.defineProperty(input.element, 'value', { value: '', writable: true })

    await input.trigger('change')

    expect([...addFilesMock.mock.calls[0]![0]].map((file) => [file.name, file instanceof PackagedEpub])).toEqual([['Dune.epub', true]])
    wrapper.unmount()
  })

  it('ignores a drop that carries no files', async () => {
    addFilesMock.mockClear()
    const wrapper = shallowMount(BookDockView)

    await wrapper.get('main').trigger('drop', { dataTransfer: { files: [] } })

    expect(addFilesMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('BookDockView links from the command palette', () => {
  it('filters by the search and opens the file the palette picked, then clears the link', async () => {
    route.query = reactive({ search: 'dune', file: '5' })
    apiMock.mockImplementation(async (url: string) =>
      url.includes('/files/5')
        ? ({ ok: true, json: async () => ({ id: 5, fileName: 'Dune.epub' }) } as Response)
        : ({ ok: true, json: async () => ({ items: [], total: 0, page: 1, size: 20 }) } as Response),
    )
    const wrapper = shallowMount(BookDockView, { global: { stubs: { Teleport: true } } })

    await vi.waitFor(() => expect(apiMock.mock.calls.some(([url]) => url.includes('/files/5'))).toBe(true))
    expect(apiMock.mock.calls.some(([url]) => url.includes('search=dune'))).toBe(true)
    expect(replaceMock).toHaveBeenCalledWith({ query: {} })
    await vi.waitFor(() => expect(wrapper.findComponent({ name: 'BookDockEditorSheet' }).exists()).toBe(true))
    wrapper.unmount()
    route.query = reactive({})
  })
})

describe('BookDockView filing progress (fork)', () => {
  const filing: BookDockFilingProgress = { runId: 'r1', status: 'filing', total: 240, done: 87, failed: 0, currentTitle: 'Dune' }

  async function mountWithWindow() {
    const items = [{ id: 1, fileName: 'a.epub' }]
    apiMock.mockImplementation(async () => ({ ok: true, json: async () => ({ items, total: 1, page: 1, size: 20 }) }) as Response)
    const wrapper = shallowMount(BookDockView, { global: { stubs: { Teleport: true } } })
    await flushPromises()
    wrapper.findComponent({ name: 'BookDockListBar' }).vm.$emit('toggle-select-all')
    await flushPromises()
    wrapper.findComponent({ name: 'BookDockListBar' }).vm.$emit('finalize')
    await flushPromises()
    return wrapper
  }

  it('shows a filing from before the page was opened, without its window', async () => {
    filingsState.list.value = [filing]
    const wrapper = shallowMount(BookDockView)
    await flushPromises()

    const strip = wrapper.findComponent({ name: 'BookDockFilingStrip' })
    expect(strip.props()).toMatchObject({ filing, canOpen: false })
    strip.vm.$emit('stop', 'r1')
    expect(stopFilingMock).toHaveBeenCalledWith('r1')
    wrapper.unmount()
    filingsState.list.value = []
  })

  it('updates the counts when a finished filing is dismissed', async () => {
    filingsState.list.value = [{ ...filing, status: 'finished', done: 240 }]
    const wrapper = shallowMount(BookDockView)
    await flushPromises()
    fetchStatisticsMock.mockClear()
    wrapper.findComponent({ name: 'BookDockFilingStrip' }).vm.$emit('dismiss', 'r1')

    expect(dismissFilingMock).toHaveBeenCalledWith('r1')
    expect(fetchStatisticsMock).toHaveBeenCalledOnce()
    wrapper.unmount()
    filingsState.list.value = []
  })

  it('leaves out a filing of a single book', async () => {
    filingsState.list.value = [{ ...filing, total: 1, done: 0 }]
    const wrapper = shallowMount(BookDockView)
    await flushPromises()

    expect(wrapper.findComponent({ name: 'BookDockFilingStrip' }).exists()).toBe(false)
    wrapper.unmount()
    filingsState.list.value = []
  })

  it('swaps the window for the bar on Hide and back on Show, keeping what the window was opened for', async () => {
    const wrapper = await mountWithWindow()
    const dialog = () => wrapper.findComponent({ name: 'BookDockFinalizeDialog' })
    const strip = () => wrapper.findComponent({ name: 'BookDockFilingStrip' })
    dialog().vm.$emit('started', 'r1')
    filingsState.list.value = [filing]
    await flushPromises()
    expect(strip().exists()).toBe(false)

    dialog().vm.$emit('hide')
    await flushPromises()
    expect(dialog().props()).toMatchObject({ hidden: true, selectionPayload: { fileIds: [1] }, selectionCount: 1 })
    expect(strip().props('canOpen')).toBe(true)
    expect(wrapper.findComponent({ name: 'BookDockListBar' }).props('selectionCount')).toBe(0)

    strip().vm.$emit('open', 'r1')
    await flushPromises()
    expect(dialog().props('hidden')).toBe(false)
    expect(strip().exists()).toBe(false)

    dialog().vm.$emit('finalized')
    await flushPromises()
    expect(dialog().exists()).toBe(false)
    expect(dismissFilingMock).toHaveBeenCalledWith('r1')
    wrapper.unmount()
    filingsState.list.value = []
  })
})

describe('BookDockView statistics (fork)', () => {
  it('counts merged files as one book next to the file count', () => {
    statisticsState.value = {
      totalSizeBytes: 3000,
      byFormat: [
        { format: 'epub', count: 785, sizeBytes: 1000 },
        { format: 'm4b', count: 539, sizeBytes: 2000 },
        { format: 'pdf', count: 4, sizeBytes: 0 },
      ],
      itemCount: 1311,
      fileCount: 1328,
    }
    const wrapper = shallowMount(BookDockView)
    expect(wrapper.get('[data-testid="book-dock-books-and-files"]').text()).toBe('1,311 books · 1,328 files')
    wrapper.unmount()
  })

  it('filters the list by the types picked, and sizes the list to them', async () => {
    statisticsState.value = {
      totalSizeBytes: 3000,
      byFormat: [
        { format: 'epub', count: 75, sizeBytes: 1000 },
        { format: 'm4b', count: 3038, sizeBytes: 2000 },
      ],
      itemCount: 3113,
      fileCount: 3113,
    }
    const items = [{ id: 1, fileName: 'a.epub' }]
    apiMock.mockImplementation(async () => ({ ok: true, json: async () => ({ items, total: 1, page: 1, size: 20 }) }) as Response)
    const wrapper = shallowMount(BookDockView)
    await flushPromises()
    apiMock.mockClear()
    wrapper.findComponent({ name: 'BookDockFormatFilter' }).vm.$emit('toggle', 'epub')
    await flushPromises()

    expect(apiMock.mock.calls.map(([url]) => url).find((url) => url.startsWith('/api/v1/book-dock/files?'))).toContain('formats=epub')
    expect(wrapper.findComponent({ name: 'BookDockFormatFilter' }).props('active')).toEqual(['epub'])
    expect(wrapper.findComponent({ name: 'BookDockListBar' }).props('totalSizeBytes')).toBe(1000)
    wrapper.unmount()
    statisticsState.value = null
  })

  it('counts again after live changes, once for a run of them', async () => {
    const wrapper = shallowMount(BookDockView)
    await flushPromises()
    fetchStatisticsMock.mockClear()
    vi.useFakeTimers()
    const changed = onBookDockChangeMock.mock.lastCall![0]
    changed()
    changed()
    vi.advanceTimersByTime(500)
    vi.useRealTimers()
    expect(fetchStatisticsMock).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('keeps a picked type on show when the counts are missing', async () => {
    statisticsState.value = {
      totalSizeBytes: 0,
      byFormat: [
        { format: 'epub', count: 1, sizeBytes: 0 },
        { format: 'm4b', count: 1, sizeBytes: 0 },
      ],
      itemCount: 2,
      fileCount: 2,
    }
    const wrapper = shallowMount(BookDockView)
    wrapper.findComponent({ name: 'BookDockFormatFilter' }).vm.$emit('toggle', 'epub')
    statisticsRef.value!.value = null
    await flushPromises()
    expect(wrapper.findComponent({ name: 'BookDockFormatFilter' }).props()).toEqual({ formats: [], active: ['epub'] })
    wrapper.unmount()
    statisticsState.value = null
  })

  it('counts the file types of the dock being shown', async () => {
    const wrapper = shallowMount(BookDockView)
    await flushPromises()
    fetchStatisticsMock.mockClear()
    wrapper.findComponent({ name: 'BookDockSwitcher' }).vm.$emit('select', 7)
    await flushPromises()
    expect(fetchStatisticsMock).toHaveBeenCalledWith(7)
    wrapper.unmount()
  })

  it('says only books when nothing is merged', () => {
    statisticsState.value = { totalSizeBytes: 0, byFormat: [{ format: 'epub', count: 3, sizeBytes: 0 }], itemCount: 3, fileCount: 3 }
    const wrapper = shallowMount(BookDockView)
    expect(wrapper.find('[data-testid="book-dock-statistics"]').exists()).toBe(false)
    wrapper.unmount()
    statisticsState.value = null
  })
})

describe('BookDockView editor', () => {
  it('opens a linked file outside the visible page and preserves the dock filter', async () => {
    route.query = { dock: '7', file: '41' }
    const file = { id: 41, fileName: 'Austen.epub', status: 'ready' }
    try {
      await apiMock.withImplementation(
        async (url) => {
          const data = url === '/api/v1/book-dock/files/41' ? file : { items: [], total: 0 }
          return { ok: true, json: async () => data } as Response
        },
        async () => {
          const wrapper = shallowMount(BookDockView, { global: { stubs: { Teleport: true } } })
          await flushPromises()
          expect(wrapper.getComponent({ name: 'BookDockEditorSheet' }).props('file')).toEqual(file)
          expect(replaceMock).toHaveBeenCalledWith({ query: { dock: '7' } })
          wrapper.unmount()
        },
      )
    } finally {
      route.query = {}
    }
  })

  it('refreshes an open editor when extraction moves the file off the current list', async () => {
    const pending: BookDockFile = {
      id: 1,
      fileName: 'Dune.epub',
      fileSize: 1024,
      format: 'epub',
      status: 'pending',
      embeddedMetadata: null,
      selectedMetadata: null,
      fetchedMetadata: null,
      targetLibraryId: null,
      targetFolderId: null,
      confidence: null,
      fetchedMetadataSources: null,
      errorMessage: null,
      metadataEditedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      unitFiles: [],
    }
    const ready: BookDockFile = {
      ...pending,
      status: 'ready',
      embeddedMetadata: { title: 'Dune', authors: ['Frank Herbert'] },
      updatedAt: '2026-01-01T00:01:00.000Z',
    }
    let extracted = false
    await apiMock.withImplementation(
      async (url) => {
        const file = extracted ? ready : pending
        const items = extracted ? [] : [pending]
        const data = url === '/api/v1/book-dock/files/1' ? file : { items, total: items.length, page: 1, size: 20 }
        return { ok: true, json: async () => data } as Response
      },
      async () => {
        const wrapper = shallowMount(BookDockView, { global: { stubs: { Teleport: true } } })
        await flushPromises()
        wrapper.getComponent({ name: 'BookDockFileListView' }).vm.$emit('open', pending)
        await flushPromises()
        const editedFile = () => wrapper.getComponent({ name: 'BookDockEditorSheet' }).props('file')
        expect(editedFile()).toEqual(pending)

        extracted = true
        onBookDockChangeMock.mock.lastCall![0]()
        await vi.waitFor(() => expect(editedFile()).toEqual(ready))
        wrapper.unmount()
      },
    )
  })
})

describe('BookDockView docks', () => {
  function resetRoute(query: Record<string, string> = {}) {
    route.query = reactive(query)
    apiMock.mockClear()
    replaceMock.mockClear()
    addFilesMock.mockClear()
  }

  it('opens on the dock the link names', async () => {
    resetRoute({ dock: '7' })
    const wrapper = shallowMount(BookDockView)

    await vi.waitFor(() => expect(apiMock.mock.calls.some(([url]) => url.startsWith('/api/v1/book-dock/files?'))).toBe(true))
    const filesUrl = apiMock.mock.calls.map(([url]) => url).find((url) => url.startsWith('/api/v1/book-dock/files?'))
    expect(filesUrl).toContain('dock=7')
    expect(wrapper.findComponent({ name: 'BookDockSwitcher' }).props('current')).toBe(7)
    wrapper.unmount()
  })

  it('reads an unknown dock in the link as every dock', async () => {
    resetRoute({ dock: 'fiction' })
    const wrapper = shallowMount(BookDockView)

    await vi.waitFor(() => expect(apiMock).toHaveBeenCalled())
    const filesUrl = apiMock.mock.calls.map(([url]) => url).find((url) => url.startsWith('/api/v1/book-dock/files?'))
    expect(filesUrl).not.toContain('dock=')
    wrapper.unmount()
  })

  it('puts the chosen dock in the address and loads its files', async () => {
    resetRoute()
    const wrapper = shallowMount(BookDockView)

    wrapper.findComponent({ name: 'BookDockSwitcher' }).vm.$emit('select', 'unsorted')

    await vi.waitFor(() => expect(replaceMock).toHaveBeenCalledWith({ query: { dock: 'unsorted' } }))
    await vi.waitFor(() => expect(apiMock.mock.calls.at(-1)?.[0]).toContain('dock=unsorted'))
    wrapper.unmount()
  })

  it('uploads what is dropped into the dock being viewed', async () => {
    resetRoute({ dock: '7' })
    const wrapper = shallowMount(BookDockView)
    const files = [new File(['x'], 'dune.epub')]

    await wrapper.get('main').trigger('drop', { dataTransfer: { files } })

    expect(addFilesMock).toHaveBeenCalledWith(files, fictionTarget)
    wrapper.unmount()
  })

  it('sends the upload button on All docks to the chosen default dock', async () => {
    defaultUpload.target = fictionTarget
    resetRoute()
    const wrapper = shallowMount(BookDockView, { global: { stubs: titleRowStub } })
    await flushPromises()

    expect(wrapper.findComponent({ name: 'BookDockActionCluster' }).props('uploadTarget')).toEqual(fictionTarget)
    defaultUpload.target = undefined
    wrapper.unmount()
  })

  it('keeps the upload button on Unsorted and on All docks without a default going to Unsorted', async () => {
    defaultUpload.target = fictionTarget
    resetRoute({ dock: 'unsorted' })
    const unsorted = shallowMount(BookDockView, { global: { stubs: titleRowStub } })
    await flushPromises()
    expect(unsorted.findComponent({ name: 'BookDockActionCluster' }).props('uploadTarget')).toBeNull()
    unsorted.unmount()

    defaultUpload.target = undefined
    resetRoute()
    const all = shallowMount(BookDockView, { global: { stubs: titleRowStub } })
    await flushPromises()
    expect(all.findComponent({ name: 'BookDockActionCluster' }).props('uploadTarget')).toBeNull()
    all.unmount()
  })

  it('sends a drop on every dock to Unsorted even when a default dock is set', async () => {
    defaultUpload.target = fictionTarget
    resetRoute()
    const wrapper = shallowMount(BookDockView)
    const files = [new File(['x'], 'dune.epub')]

    await wrapper.get('main').trigger('drop', { dataTransfer: { files } })

    expect(addFilesMock).toHaveBeenCalledWith(files, null)
    defaultUpload.target = undefined
    wrapper.unmount()
  })

  it('sends a drop on every dock to Unsorted', async () => {
    resetRoute()
    const wrapper = shallowMount(BookDockView)
    const files = [new File(['x'], 'dune.epub')]

    await wrapper.get('main').trigger('drop', { dataTransfer: { files } })

    expect(addFilesMock).toHaveBeenCalledWith(files, null)
    wrapper.unmount()
  })
})

describe('BookDockView manager controls', () => {
  it('shows dock facts and the folders that need attention only to a dock manager', async () => {
    for (const manager of [false, true]) {
      access.manager = manager
      route.query = reactive({ dock: '7' })
      const docked = shallowMount(BookDockView)
      await flushPromises()
      expect(docked.findComponent({ name: 'BookDockFacts' }).exists()).toBe(manager)
      docked.unmount()

      route.query = reactive({})
      const all = shallowMount(BookDockView)
      await flushPromises()
      expect(all.findComponent({ name: 'BookDockAttention' }).exists()).toBe(manager)
      all.unmount()
    }
    access.manager = false
  })
})
