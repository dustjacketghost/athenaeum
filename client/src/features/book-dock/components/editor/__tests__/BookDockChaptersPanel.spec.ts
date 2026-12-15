import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { AudiobookChapter, BookDockFile, BookDockMetadata } from '@bookorbit/types'
import { setI18nLocale } from '@/i18n'
import { provideBookDockEditor, type BookDockEditor } from '../../../composables/useBookDockEditor'
import BookDockChaptersPanel from '../BookDockChaptersPanel.vue'

vi.mock('@tanstack/vue-virtual', async () => {
  const { computed } = await import('vue')
  return {
    useVirtualizer: (options: { value: { count: number } }) =>
      computed(() => ({
        getVirtualItems: () => Array.from({ length: options.value.count }, (_, index) => ({ index, key: index, start: index * 46 })),
        getTotalSize: () => options.value.count * 46,
        measure: vi.fn<() => void>(),
        measureElement: vi.fn<(element: Element) => void>(),
        scrollToIndex: vi.fn<() => void>(),
      })),
  }
})

const FILE = { id: 4, embeddedMetadata: { chapters: [{ title: 'From file', startMs: 0 }] } } as unknown as BookDockFile

function fakeEditor(chapters: AudiobookChapter[]) {
  const base = ref<BookDockMetadata>({ durationSeconds: 3600, chapters })
  const setChapters = vi.fn<(next: AudiobookChapter[]) => Promise<BookDockFile>>(async (next) => {
    base.value = { ...base.value, chapters: next }
    return FILE
  })
  const editor = {
    base,
    form: reactive({ durationSeconds: 3600, providerIds: { audibleId: '' } }),
    chapters: ref(chapters),
    fileChapters: ref(FILE.embeddedMetadata!.chapters!),
    setChapters,
    registerFlush: () => () => undefined,
  } as unknown as BookDockEditor
  return { editor, setChapters }
}

let wrapper: VueWrapper | null = null

async function setup(chapters: AudiobookChapter[]) {
  await setI18nLocale('en')
  const fake = fakeEditor(chapters)
  const Host = defineComponent({
    setup() {
      provideBookDockEditor(fake.editor)
      return () => h(BookDockChaptersPanel, { file: FILE })
    },
  })
  wrapper = mount(Host)
  await flushPromises()
  return { wrapper, ...fake }
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.useRealTimers()
})

describe('BookDockChaptersPanel', () => {
  it('shows the chapters kept with the file', async () => {
    const { wrapper } = await setup([
      { title: 'Opening', startMs: 0 },
      { title: 'The desert', startMs: 600_000 },
    ])

    const titles = wrapper.findAll('input').map((input) => (input.element as HTMLInputElement).value)
    expect(titles).toEqual(expect.arrayContaining(['Opening', 'The desert']))
    expect(wrapper.get('[data-testid="book-dock-chapters-status"]').text()).toContain('2 chapters saved')
  })

  it('saves a new chapter with the file a moment after the change', async () => {
    vi.useFakeTimers()
    const { wrapper, setChapters } = await setup([{ title: 'Opening', startMs: 0 }])

    await wrapper.get('[data-testid="book-dock-chapters-add"]').trigger('click')
    expect(setChapters).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1000)
    expect(setChapters).toHaveBeenCalledTimes(1)
    const saved = setChapters.mock.calls[0]![0]
    expect(saved).toHaveLength(2)
    expect(saved[0]).toEqual({ title: 'Opening', startMs: 0 })
    await flushPromises()
    expect(wrapper.get('[data-testid="book-dock-chapters-status"]').text()).toContain('2 chapters saved')
  })
})
