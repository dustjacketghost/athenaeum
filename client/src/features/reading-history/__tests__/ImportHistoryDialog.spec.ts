import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { Permission, type ReadHistoryImportPreview, type ReadHistoryImportRow } from '@bookorbit/types'
import { activateI18nLocale } from '@/i18n'
import ImportHistoryDialog from '../components/ImportHistoryDialog.vue'

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => mocks.permissions.has(name) }),
}))
vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<(message: string) => void>(), warning: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() },
}))

const DIALOG_STUBS = {
  DialogRoot: { template: '<div><slot /></div>' },
  DialogPortal: { template: '<div><slot /></div>' },
  DialogOverlay: { template: '<div />' },
  DialogContent: defineComponent({ template: '<div><slot /></div>' }),
  DialogTitle: { template: '<h2><slot /></h2>' },
  DialogDescription: { template: '<p><slot /></p>' },
  DialogClose: { template: '<div><slot /></div>' },
}

function row(overrides: Partial<ReadHistoryImportRow>): ReadHistoryImportRow {
  return {
    key: 'k',
    sourceTitle: 'Dune',
    sourceAuthors: ['Frank Herbert'],
    sourceStatusLabel: 'Read',
    importedStatus: 'read',
    startedOn: '2021-01-02',
    finishedOn: '2021-01-20',
    reads: [],
    progressPercent: null,
    sourceRating: 4.25,
    rating: 4,
    localBookId: 1,
    localTitle: 'Dune',
    localAuthors: ['Frank Herbert'],
    localStatus: null,
    matchMethod: 'isbn',
    outcome: 'will_update',
    reason: 'Sets the reading status, adds the rating',
    setsStatus: true,
    setsProgress: false,
    setsRating: true,
    ...overrides,
  }
}

const preview: ReadHistoryImportPreview = {
  source: 'storygraph',
  summary: { total: 3, willUpdate: 1, needsReview: 1, upToDate: 0, unmatched: 1, skipped: 0, statuses: 1, progress: 0, ratings: 1 },
  rows: [
    row({ key: 'sure' }),
    row({ key: 'maybe', outcome: 'needs_review', matchMethod: 'title_author', localTitle: 'Piranesi', sourceTitle: 'Piranesi' }),
    row({ key: 'missing', outcome: 'unmatched', localBookId: null, localTitle: null, sourceTitle: 'Lost Book' }),
  ],
}

let wrapper: VueWrapper | null = null

beforeAll(() => {
  activateI18nLocale('en')
})

beforeEach(() => {
  mocks.permissions = new Set([Permission.StorygraphSync, Permission.ManageAppSettings])
  mocks.api.mockReset()
  mocks.api.mockImplementation(async (url) => {
    if (String(url).endsWith('/preview')) return new Response(JSON.stringify(preview), { status: 200 })
    return new Response(JSON.stringify({ source: 'storygraph', applied: 1, statusesApplied: 1, progressApplied: 0, ratingsApplied: 1, failed: 0 }), {
      status: 200,
    })
  })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

function mountDialog() {
  wrapper = mount(ImportHistoryDialog, { attachTo: document.body, props: { open: true }, global: { stubs: DIALOG_STUBS } })
  return wrapper
}

async function chooseFile(dialog: VueWrapper, text: string) {
  const input = dialog.get('[data-testid="storygraph-file"]')
  const file = new File([text], 'storygraph.csv', { type: 'text/csv' })
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  await flushPromises()
}

describe('ImportHistoryDialog', () => {
  it('previews a StoryGraph file and imports only the confident rows by default', async () => {
    const dialog = mountDialog()
    await chooseFile(dialog, 'Title,Read Status\nDune,read')
    await dialog.get('[data-testid="import-check"]').trigger('click')
    await flushPromises()

    expect(mocks.api).toHaveBeenCalledWith('/api/v1/read-history-import/storygraph/preview', expect.objectContaining({ method: 'POST' }))
    expect((dialog.get('[data-key="sure"]').element as HTMLInputElement).checked).toBe(true)
    expect((dialog.get('[data-key="maybe"]').element as HTMLInputElement).checked).toBe(false)
    expect(dialog.find('[data-key="missing"]').exists()).toBe(false)

    await dialog.get('[data-testid="import-apply"]').trigger('click')
    await flushPromises()

    const [, init] = mocks.api.mock.calls.at(-1)!
    expect(JSON.parse(String(init?.body))).toEqual({ csv: 'Title,Read Status\nDune,read', selectedKeys: ['sure'] })
    expect(dialog.emitted('imported')).toHaveLength(1)
    expect(dialog.get('[data-testid="import-result"]').text()).toContain('Imported 1 book')
  })

  it('includes a title and author match once it is ticked', async () => {
    const dialog = mountDialog()
    await chooseFile(dialog, 'csv')
    await dialog.get('[data-testid="import-check"]').trigger('click')
    await flushPromises()
    await dialog.get('[data-key="maybe"]').trigger('change')
    await dialog.get('[data-testid="import-apply"]').trigger('click')
    await flushPromises()

    const [, init] = mocks.api.mock.calls.at(-1)!
    expect(JSON.parse(String(init?.body)).selectedKeys).toEqual(['sure', 'maybe'])
  })

  it('sends the Audiobookshelf address and key and shows the server error', async () => {
    mocks.api.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Audiobookshelf API credentials must belong to an admin or root user' }), { status: 400 }),
    )
    const dialog = mountDialog()
    await dialog
      .findAll('button')
      .find((button) => button.text() === 'Audiobookshelf')!
      .trigger('click')
    await dialog.get('[data-testid="abs-url"]').setValue('http://10.0.0.5:13378')
    await dialog.get('[data-testid="abs-key"]').setValue('secret')
    await dialog.get('[data-testid="import-check"]').trigger('click')
    await flushPromises()

    const [url, init] = mocks.api.mock.calls[0]!
    expect(url).toBe('/api/v1/read-history-import/audiobookshelf/preview')
    expect(JSON.parse(String(init?.body))).toEqual({ serverUrl: 'http://10.0.0.5:13378', apiKey: 'secret' })
    expect(dialog.get('[role="alert"]').text()).toContain('admin or root user')
  })

  it('offers only StoryGraph to a reader without the settings permission', () => {
    mocks.permissions = new Set([Permission.StorygraphSync])
    const dialog = mountDialog()
    expect(dialog.findAll('button').some((button) => button.text() === 'Audiobookshelf')).toBe(false)
    expect(dialog.find('[data-testid="storygraph-file"]').exists()).toBe(true)
  })
})
