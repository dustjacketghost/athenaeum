import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { BookDockFile, BookDockMetadata } from '@bookorbit/types'
import { useBookDockEditor, type BookDockEditor } from '../useBookDockEditor'

const pending: { record: BookDockMetadata; resolve: (file: BookDockFile | null) => void }[] = []
const saveMetadata = vi.fn<(id: number, record: BookDockMetadata) => Promise<BookDockFile | null>>(
  (_id, record) => new Promise((resolve) => pending.push({ record, resolve })),
)

vi.mock('../useBookDockDetail', async () => {
  const { ref } = await import('vue')
  return {
    useBookDockDetail: () => ({
      saved: ref(false),
      saveError: ref(null),
      setTarget: vi.fn<() => void>(),
      coverUrl: () => '',
      saveMetadata,
    }),
  }
})

const FILE = {
  id: 7,
  status: 'ready',
  processing: null,
  embeddedMetadata: { title: 'Dune' },
  selectedMetadata: { title: 'Dune', chapters: [{ title: 'One', startMs: 0 }] },
} as unknown as BookDockFile

function setup(file = FILE) {
  let editor!: BookDockEditor
  const Host = defineComponent({
    setup() {
      editor = useBookDockEditor(ref(file), () => undefined)
      return () => h('div')
    },
  })
  const wrapper = mount(Host)
  return { editor, wrapper }
}

describe('useBookDockEditor saves', () => {
  it('sends saves one at a time, each with every change made before its turn', async () => {
    pending.length = 0
    const { editor, wrapper } = setup()
    await flushPromises()

    void editor.saveNow()
    await flushPromises()
    expect(pending).toHaveLength(1)

    editor.form.title = 'Dune Messiah'
    void editor.setChapters([{ title: 'Two', startMs: 0 }])
    await flushPromises()
    // The second save waits for the first to answer.
    expect(pending).toHaveLength(1)

    pending[0]!.resolve({ ...FILE })
    await flushPromises()
    expect(pending).toHaveLength(2)
    expect(pending[1]!.record).toMatchObject({ title: 'Dune Messiah', chapters: [{ title: 'Two', startMs: 0 }] })
    // The first answer did not put the old chapters back.
    expect(editor.chapters.value).toEqual([{ title: 'Two', startMs: 0 }])
    pending[1]!.resolve({ ...FILE })
    wrapper.unmount()
  })

  it('says Details could not be saved when a save fails, and which tab still has unsaved edits', async () => {
    pending.length = 0
    const { editor, wrapper } = setup()
    await flushPromises()

    const unregister = editor.registerFlush(async () => false)
    await expect(editor.flush()).resolves.toBe('chapters')
    unregister()

    editor.form.title = 'Changed'
    const result = editor.flush()
    await flushPromises()
    pending.at(-1)!.resolve(null)
    await expect(result).resolves.toBe('details')
    wrapper.unmount()
  })
  it('counts a save that never reached the server as failed, and tries it again on the next Done', async () => {
    pending.length = 0
    const { editor, wrapper } = setup()
    await flushPromises()

    saveMetadata.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    editor.form.title = 'Offline edit'
    await expect(editor.flush()).resolves.toBe('details')

    const retry = editor.flush()
    await flushPromises()
    expect(pending.at(-1)!.record).toMatchObject({ title: 'Offline edit' })
    pending.at(-1)!.resolve({ ...FILE })
    await expect(retry).resolves.toBe('saved')
    wrapper.unmount()
  })

  it("takes an age group picked among a search result's genre words", async () => {
    pending.length = 0
    const { editor, wrapper } = setup()
    await flushPromises()

    void editor.applyPatch({ genres: ['Romance'] }, { ageGroupId: 4 })
    await flushPromises()
    expect(pending.at(-1)!.record).toMatchObject({ genres: ['Romance'], ageGroupId: 4 })
    for (const entry of pending) entry.resolve({ ...FILE })
    wrapper.unmount()
  })

  describe('First published', () => {
    const dated = (extra: BookDockMetadata = {}) => ({ ...FILE, selectedMetadata: { title: 'Dune', publishedYear: 2023, ...extra } }) as BookDockFile

    async function applied(file: BookDockFile, ...args: Parameters<BookDockEditor['applyPatch']>) {
      pending.length = 0
      const { editor, wrapper } = setup(file)
      await flushPromises()
      void editor.applyPatch(...args)
      await flushPromises()
      const { record } = pending.at(-1)!
      for (const entry of pending) entry.resolve({ ...file })
      wrapper.unmount()
      return record
    }

    it("shows a blank one as the published year without saving the file for it, unless it's locked", async () => {
      pending.length = 0
      const open = setup(dated())
      const locked = setup(dated({ lockedFields: ['originalPublishedYear'] }))
      await flushPromises()
      expect(open.editor.form.originalPublishedYear).toBe(2023)
      expect(locked.editor.form.originalPublishedYear).toBeNull()
      open.wrapper.unmount()
      locked.wrapper.unmount()
      await flushPromises()
      expect(pending).toHaveLength(0)
    })

    it('moves a filled year with a picked date, and leaves a saved one', async () => {
      const patch = { publishedDate: '2024-05-01', publishedYear: 2024 }
      expect((await applied(dated(), patch, {})).originalPublishedYear).toBe(2024)
      expect((await applied(dated({ originalPublishedYear: 2015 }), patch, {})).originalPublishedYear).toBe(2015)
    })

    it("takes the picked date's own first year over a filled one, not over a saved or locked one", async () => {
      const patch = { publishedDate: '2024-05-01', publishedYear: 2024 }
      const known = { firstPublishedYear: 1965 }
      expect((await applied(dated(), patch, known)).originalPublishedYear).toBe(1965)
      expect((await applied(dated({ originalPublishedYear: 2015 }), patch, known)).originalPublishedYear).toBe(2015)
      expect((await applied(dated({ lockedFields: ['originalPublishedYear'] }), patch, known)).originalPublishedYear).toBeUndefined()
    })

    it('keeps a filled year that was then locked', async () => {
      pending.length = 0
      const { editor, wrapper } = setup(dated())
      await flushPromises()
      editor.toggleLock('originalPublishedYear')
      void editor.applyPatch({ publishedYear: 2024 }, { firstPublishedYear: 1965 })
      await flushPromises()
      expect(pending.at(-1)!.record.originalPublishedYear).toBe(2023)
      for (const entry of pending) entry.resolve({ ...FILE })
      wrapper.unmount()
    })
  })
})
