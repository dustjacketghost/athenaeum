import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { api } from '@/lib/api'
import { createUuid } from '@/lib/uuid'
import type { BookDockFilingRunState, BookDockFinalizeResult, BookDockFinalizeOverride } from '@bookorbit/types'
import { useBookDockFilings } from './useBookDockFilings'

const RESULT_POLL_MS = 3000
const RESULT_POLL_MAX_FAILURES = 20

export function useBookDockFinalize(expectedTotal: () => number = () => 0) {
  const result = ref<BookDockFinalizeResult | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const runId = ref<string | null>(null)
  const { filings, follow, begin, update, finish, release, dismiss } = useBookDockFilings()
  const progress = computed(() => filings.value.find((filing) => filing.runId === runId.value) ?? null)

  let disposed = false
  if (getCurrentScope()) onScopeDispose(() => (disposed = true))

  /**
   * Fork: filing hundreds of books is one long request, which a proxy may cut off while the server
   * carries on. The result is then picked up here. Null when the server does not know the filing.
   */
  async function resultAfterCutOff(id: string): Promise<BookDockFinalizeResult | null> {
    let failures = 0
    while (!disposed && failures < RESULT_POLL_MAX_FAILURES) {
      try {
        const res = await api(`/api/v1/book-dock/finalize/runs/${id}`)
        if (res.status === 404) return null
        if (res.ok) {
          failures = 0
          const state = (await res.json()) as BookDockFilingRunState
          if (state.result) return state.result
          if (!disposed) update(state.progress)
        } else failures++
      } catch {
        failures++
      }
      await new Promise((resolve) => setTimeout(resolve, RESULT_POLL_MS))
    }
    return null
  }

  async function finalize(payload: {
    fileIds?: number[]
    selectAll?: boolean
    excludedIds?: number[]
    status?: string
    needsReview?: boolean
    readyToFile?: boolean
    search?: string
    defaultLibraryId?: number
    defaultFolderId?: number
    overrides?: BookDockFinalizeOverride[]
  }) {
    const id = createUuid()
    runId.value = id
    loading.value = true
    error.value = null
    result.value = null
    follow()
    begin(id, expectedTotal())

    let failure: string | null = null
    try {
      const res = await api('/api/v1/book-dock/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, runId: id }),
      })

      if (res.ok) {
        result.value = await res.json()
      } else {
        const body = await res.json().catch(() => null)
        failure = (body as { message?: string } | null)?.message ?? `Error ${res.status}`
        if (res.status >= 500) result.value = await resultAfterCutOff(id)
      }
    } catch (e) {
      failure = e instanceof Error ? e.message : 'Finalize failed'
      result.value = await resultAfterCutOff(id)
    } finally {
      if (result.value) finish(id, result.value)
      else {
        error.value = failure
        if (disposed) release(id)
        else dismiss(id)
      }
      loading.value = false
    }
  }

  function reset() {
    result.value = null
    error.value = null
    runId.value = null
  }

  return { result, loading, error, runId, progress, finalize, reset }
}
