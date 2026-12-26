import { computed, ref } from 'vue'
import type { Socket } from 'socket.io-client'
import { BOOK_DOCK_FILING_EVENT, type BookDockFilingProgress, type BookDockFinalizeResult } from '@bookorbit/types'

import { api } from '@/lib/api'
import { getBookDockSocket } from './useBookDockSummary'

const RUNS_URL = '/api/v1/book-dock/finalize/runs'

/** Every filing this person has under way, from any tab, plus the ones that just ended. */
const filings = ref<BookDockFilingProgress[]>([])
let socket: Socket | null = null

function isStale(next: BookDockFilingProgress, known: BookDockFilingProgress): boolean {
  if (known.status === 'finished') return next.status !== 'finished'
  return next.status !== 'finished' && next.done < known.done
}

function apply(progress: BookDockFilingProgress) {
  const index = filings.value.findIndex((filing) => filing.runId === progress.runId)
  if (index === -1) filings.value.push(progress)
  else if (!isStale(progress, filings.value[index]!)) filings.value[index] = progress
}

/** Catches up after opening the page or losing the connection, when events may have been missed. */
async function refresh(): Promise<void> {
  const before = new Set(filings.value.map((filing) => filing.runId))
  try {
    const res = await api(RUNS_URL)
    if (!res.ok) return
    const active = (await res.json()) as BookDockFilingProgress[]
    const activeIds = new Set(active.map((filing) => filing.runId))
    // One that began while this was loading is not in the answer yet, so only known ones can be over.
    filings.value = filings.value.filter((filing) => filing.status === 'finished' || activeIds.has(filing.runId) || !before.has(filing.runId))
    active.forEach(apply)
  } catch {
    // The next event or reconnect brings it up to date.
  }
}

function follow() {
  if (socket) return
  socket = getBookDockSocket()
  socket.on(BOOK_DOCK_FILING_EVENT, apply)
  socket.on('connect', () => void refresh())
  if (socket.connected) void refresh()
}

async function stop(runId: string): Promise<boolean> {
  try {
    const res = await api(`${RUNS_URL}/${runId}/stop`, { method: 'POST' })
    if (!res.ok) return false
    apply((await res.json()) as BookDockFilingProgress)
    return true
  } catch {
    return false
  }
}

/** The filing's own request answered, which settles it even when the socket is down. */
function finish(runId: string, result: BookDockFinalizeResult) {
  const total = result.total + (result.notStarted ?? 0)
  apply({ runId, status: 'finished', total, done: result.total, failed: result.failed, currentTitle: null })
}

function dismiss(runId: string) {
  filings.value = filings.value.filter((filing) => filing.runId !== runId)
}

export function useBookDockFilings() {
  return { filings: computed(() => filings.value), follow, stop, finish, dismiss }
}
