import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookChapterJobState, BookChaptersState, BookDetail, SaveBookChaptersRequest } from '@bookorbit/types'
import { setI18nLocale } from '@/i18n'
import { api } from '@/lib/api'
import ChaptersTab from '../ChaptersTab.vue'

const toast = vi.hoisted(() =>
  Object.assign(vi.fn<(message: string) => void>(), {
    error: vi.fn<(message: string) => void>(),
    success: vi.fn<(message: string) => void>(),
  }),
)

vi.mock('vue-sonner', () => ({ toast }))

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ query: {} }),
  useRouter: () => ({}),
  onBeforeRouteUpdate: vi.fn<typeof import('vue-router').onBeforeRouteUpdate>(),
  onBeforeRouteLeave: vi.fn<typeof import('vue-router').onBeforeRouteLeave>(),
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: vi.fn<typeof api>(),
}))

vi.mock('@/features/library/composables/useLibraryPermissions', () => ({
  useLibraryPermissions: () => ({ hasLibraryPermission: () => true }),
}))

vi.mock('@tanstack/vue-virtual', async () => {
  const { computed } = await import('vue')
  return {
    useVirtualizer: (options: { value: { count: number } }) =>
      computed(() => ({
        getVirtualItems: () => Array.from({ length: options.value.count }, (_, index) => ({ index, key: index, start: index * 46 })),
        getTotalSize: () => options.value.count * 46,
        measure: vi.fn<() => void>(),
        measureElement: vi.fn<(element: Element) => void>(),
        scrollToIndex: vi.fn<(index: number) => void>(),
      })),
  }
})

const CHAPTERS_URL = '/api/v1/books/1/chapters'
const INITIAL = {
  revision: 'a'.repeat(64),
  chapters: [
    { title: 'Opening', startMs: 0 },
    { title: 'Second', startMs: 12_000 },
  ],
  source: 'embedded',
  derived: false,
  locked: false,
  updatedAt: null,
  updatedBy: null,
  totalDurationMs: 20_000,
  tracks: [{ fileId: 1, name: 'book.m4b', startMs: 0, durationMs: 20_000 }],
  audibleId: null,
  versionCount: 0,
  audibleRegion: 'us',
  sources: { ebookFileId: null, readAlongFileId: null },
  writeBack: { available: true, reason: null, fileCount: 1, autoWrite: true },
} satisfies BookChaptersState
const WRITING: BookChapterJobState = { id: 'job-1', kind: 'write', status: 'processing', filesWritten: 0, filesTotal: 1 }

const book = {
  id: 1,
  libraryId: 1,
  title: 'Test audiobook',
  files: [{ format: 'm4b', role: 'primary' }],
  covers: { ebook: null, audio: null },
  coverSource: null,
} as BookDetail

let wrapper: VueWrapper | null = null

function button(label: string) {
  const match = wrapper!.findAll('button').find((candidate) => candidate.text() === label)
  if (!match) throw new Error(`Button not found: ${label}`)
  return match
}

beforeEach(async () => {
  await setI18nLocale('en')
  toast.mockClear()
  toast.error.mockClear()
  toast.success.mockClear()
  vi.mocked(api).mockImplementation(async (url, init) => {
    if (url === CHAPTERS_URL) {
      if (init?.method !== 'PUT') return Response.json(INITIAL)
      const request = JSON.parse(String(init.body)) as SaveBookChaptersRequest
      return Response.json({ ...INITIAL, revision: 'b'.repeat(64), chapters: request.chapters })
    }
    if (url === `${CHAPTERS_URL}/versions`) return Response.json([])
    if (url === `${CHAPTERS_URL}/jobs`) return Response.json(null)
    if (url === `${CHAPTERS_URL}/jobs/write`) return Response.json(WRITING)
    if (url === `${CHAPTERS_URL}/jobs/${WRITING.id}`) return Response.json(WRITING)
    if (url === '/api/v1/audiobooks/1/playback-state') return new Response(null, { status: 204 })
    if (url === `${CHAPTERS_URL}/analyze`) return Response.json({ windows: [] })
    if (String(url).startsWith(`${CHAPTERS_URL}/waveform?`)) return Response.json({ failed: true, peaks: [], fromMs: 0, toMs: 20_000 })
    throw new Error(`Unexpected request: ${String(url)}`)
  })
})

afterEach(() => {
  vi.useRealTimers()
  wrapper?.unmount()
  wrapper = null
})

describe('coming back while chapters are written to the files', () => {
  it.each([
    [undefined, 'Chapter operation in progress: 0 of 1 files processed.'],
    [42, 'Writing 42%'],
    [100, 'Finishing'],
  ])('says how far the write is: %s', async (percent, text) => {
    const answer = vi.mocked(api).getMockImplementation()!
    vi.mocked(api).mockImplementation(async (url, init) =>
      url === `${CHAPTERS_URL}/jobs` ? Response.json({ ...WRITING, percent }) : answer(url, init),
    )
    wrapper = mount(ChaptersTab, { props: { book }, attachTo: document.body })
    await flushPromises()

    expect(wrapper.findAll('[role="status"]').map((line) => line.text())).toContain(text)
  })
})

describe('leaving while chapters are written to the files', () => {
  it('shows no error when the page is left mid-write', async () => {
    wrapper = mount(ChaptersTab, { props: { book }, attachTo: document.body })
    await flushPromises()
    await button('Edit chapters').trigger('click')
    await wrapper.get<HTMLInputElement>('input[aria-label="Title of chapter 1"]').setValue('Draft opening')

    await button('Save and write to files').trigger('click')
    await flushPromises()
    expect(vi.mocked(api).mock.calls.some(([url]) => url === `${CHAPTERS_URL}/jobs/write`)).toBe(true)

    wrapper.unmount()
    wrapper = null
    await flushPromises()

    expect(toast.error.mock.calls).toEqual([])
  })
})
