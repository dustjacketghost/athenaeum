import { computed, ref } from 'vue'
import type { Socket } from 'socket.io-client'
import { BOOK_DOCK_FILING_EVENT, type BookDockFilingProgress, type BookDockFinalizeResult } from '@bookorbit/types'

import { api } from '@/lib/api'
import { disconnectBookDockSocket, getBookDockSocket } from './useBookDockSummary'

const RUNS_URL = '/api/v1/book-dock/finalize/runs'

/** Every filing this person has under way, from any tab, plus the ones that just ended. */
const filings = ref<BookDockFilingProgress[]>([])
let socket: Socket | null = null
/** Started by this page, whose own request settles them, so a refresh never takes them for over. */
const own = new Set<string>()
/** Closed after they ended, so an answer that was on its way does not bring them back. */
const dismissed = new Set<string>()

function isStale(next: BookDockFilingProgress, known: BookDockFilingProgress): boolean {
  if (known.status === 'finished') return next.status !== 'finished'
  if (known.status === 'stopping' && next.status === 'filing') return true
  return next.status !== 'finished' && next.done < known.done
}

function apply(progress: BookDockFilingProgress) {
  if (dismissed.has(progress.runId)) return
  const index = filings.value.findIndex((filing) => filing.runId === progress.runId)
  if (index === -1) filings.value.push(progress)
  else if (!isStale(progress, filings.value[index]!)) filings.value[index] = progress
}

/** Catches up after opening the page or losing the connection, when events may have been missed. */
async function refresh(): Promise<void> {
  const askedOn = socket
  const before = new Set(filings.value.map((filing) => filing.runId))
  try {
    const res = await api(RUNS_URL)
    if (!res.ok) return
    const active = (await res.json()) as BookDockFilingProgress[]
    if (socket !== askedOn) return
    const activeIds = new Set(active.map((filing) => filing.runId))
    // One that began while this was loading is not in the answer yet, so only known ones can be over.
    filings.value = filings.value.filter(
      (filing) => filing.status === 'finished' || activeIds.has(filing.runId) || own.has(filing.runId) || !before.has(filing.runId),
    )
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

/** Shows a filing from the moment it is started, so it can be hidden before the server's first word. */
function begin(runId: string, expectedTotal: number) {
  own.add(runId)
  apply({ runId, status: 'filing', total: expectedTotal, done: 0, failed: 0, currentTitle: null })
}

async function stop(runId: string): Promise<boolean> {
  const askedOn = socket
  try {
    const res = await api(`${RUNS_URL}/${runId}/stop`, { method: 'POST' })
    if (!res.ok) return false
    const progress = (await res.json()) as BookDockFilingProgress
    if (socket === askedOn) apply(progress)
    return true
  } catch {
    return false
  }
}

/** The filing's own request answered, which settles it even when the socket is down. */
function finish(runId: string, result: BookDockFinalizeResult) {
  // Unknown after a sign-out: it belongs to the previous account.
  if (!own.delete(runId)) return
  const total = result.total + (result.notStarted ?? 0)
  apply({ runId, status: 'finished', total, done: result.total, failed: result.failed, currentTitle: null })
}

/** This page stopped waiting for the filing, so the server's list decides again whether it is going on. */
function release(runId: string) {
  own.delete(runId)
}

function dismiss(runId: string) {
  own.delete(runId)
  if (filings.value.some((filing) => filing.runId === runId && filing.status === 'finished')) dismissed.add(runId)
  filings.value = filings.value.filter((filing) => filing.runId !== runId)
}

/** On sign-out: the next account must not see this one's filings. */
export function resetBookDockFilings(): void {
  disconnectBookDockSocket()
  socket = null
  filings.value = []
  own.clear()
  dismissed.clear()
}

export function useBookDockFilings() {
  return { filings: computed(() => filings.value), follow, begin, update: apply, stop, finish, release, dismiss }
}
