import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { BookDetail, BookDetailFile } from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { useBookFileTree } from '../useBookFileTree'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/lib/reading-progress', () => ({ fetchBookProgress: vi.fn<() => Promise<[]>>(async () => []) }))

function file(id: number, filename: string, format: string | null, role: string, sizeBytes: number): BookDetailFile {
  return {
    id,
    filename,
    format,
    role,
    sizeBytes,
    absolutePath: `/library/Book/${filename}`,
    createdAt: '2026-01-01T00:00:00Z',
    durationSeconds: null,
  }
}

function book(): BookDetail {
  return {
    id: 1,
    folderPath: '/library/Book',
    libraryName: 'library',
    audioMetadata: null,
    formatPriority: null,
    files: [
      file(1, 'Book.epub', 'epub', 'primary', 1000),
      file(2, 'cover.jpg', 'jpg', 'cover', 200),
      file(3, 'cover.jpg.bak', 'bak', 'supplement', 200),
      file(4, 'metadata.json', 'json', 'metadata', 50),
      file(5, 'metadata.json.BAK', 'bak', 'supplement', 40),
    ],
  } as unknown as BookDetail
}

describe('useBookFileTree backup files', () => {
  const { showBackupFiles } = useDisplaySettings()

  afterEach(() => {
    showBackupFiles.value = false
  })

  it('leaves .bak copies out of the list, the count and the total by default', () => {
    const tree = useBookFileTree(ref(book()))

    expect(tree.files.value.map((entry) => entry.leaf)).toEqual(['Book.epub', 'cover.jpg', 'metadata.json'])
    expect(tree.totalBytes.value).toBe(1250)
    expect(tree.groups.value.find((group) => group.key === 'extras')?.files).toHaveLength(2)
  })

  it('lists them when the setting is on', () => {
    showBackupFiles.value = true
    const tree = useBookFileTree(ref(book()))

    expect(tree.files.value).toHaveLength(5)
    expect(tree.totalBytes.value).toBe(1490)
  })
})
