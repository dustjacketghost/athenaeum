import { computed, ref } from 'vue'
import type { ReadHistoryImportPreview, ReadHistoryImportResult, ReadHistoryImportRow, ReadHistoryImportSource } from '@bookorbit/types'
import {
  applyAudiobookshelfImport,
  applyStorygraphImport,
  previewAudiobookshelfImport,
  previewStorygraphImport,
  ReadHistoryImportError,
} from '../api/read-history-import.api'

export type ImportSourceInput = { source: 'storygraph'; csv: string } | { source: 'audiobookshelf'; serverUrl: string; apiKey: string }

/** Rows the reader can choose from: ones that import something. */
export function isSelectable(row: ReadHistoryImportRow): boolean {
  return row.outcome === 'will_update' || row.outcome === 'needs_review'
}

export function useReadHistoryImport() {
  const preview = ref<ReadHistoryImportPreview | null>(null)
  const result = ref<ReadHistoryImportResult | null>(null)
  const selected = ref<Set<string>>(new Set())
  const loading = ref(false)
  const error = ref<string | null>(null)
  let input: ImportSourceInput | null = null

  const selectableRows = computed(() => preview.value?.rows.filter(isSelectable) ?? [])
  const selectedCount = computed(() => selectableRows.value.filter((row) => selected.value.has(row.key)).length)

  function reset() {
    preview.value = null
    result.value = null
    selected.value = new Set()
    error.value = null
    input = null
  }

  async function run<T>(operation: () => Promise<T>): Promise<T | null> {
    loading.value = true
    error.value = null
    try {
      return await operation()
    } catch (err) {
      error.value = err instanceof ReadHistoryImportError && err.detail ? err.detail : ''
      return null
    } finally {
      loading.value = false
    }
  }

  async function loadPreview(next: ImportSourceInput): Promise<boolean> {
    const loaded = await run(() =>
      next.source === 'storygraph'
        ? previewStorygraphImport({ csv: next.csv })
        : previewAudiobookshelfImport({ serverUrl: next.serverUrl, apiKey: next.apiKey }),
    )
    if (!loaded) return false
    input = next
    preview.value = loaded
    result.value = null
    // Title-and-author matches can be wrong, so only the confident ones start selected.
    selected.value = new Set(loaded.rows.filter((row) => row.outcome === 'will_update').map((row) => row.key))
    return true
  }

  function toggle(key: string) {
    const next = new Set(selected.value)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selected.value = next
  }

  async function apply(): Promise<ReadHistoryImportResult | null> {
    const current = input
    if (!current) return null
    const selectedKeys = selectableRows.value.filter((row) => selected.value.has(row.key)).map((row) => row.key)
    const applied = await run(() =>
      current.source === 'storygraph'
        ? applyStorygraphImport({ csv: current.csv, selectedKeys })
        : applyAudiobookshelfImport({ serverUrl: current.serverUrl, apiKey: current.apiKey, selectedKeys }),
    )
    if (applied) result.value = applied
    return applied
  }

  const source = computed<ReadHistoryImportSource | null>(() => preview.value?.source ?? null)

  return { preview, result, selected, selectedCount, selectableRows, loading, error, source, reset, loadPreview, toggle, apply }
}
