import { getCurrentScope, onScopeDispose, type Ref } from 'vue'
import { toast } from 'vue-sonner'
import type { ReadStatus, SeriesDropResult, SeriesDropUndoResult, UserBookStatus } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { api } from '@/lib/api'

type StatusChange = { bookId: number; status: ReadStatus }
type Listener = (changes: StatusChange[]) => void

const UNDO_MS = 10_000
const listeners = new Set<Listener>()

function announce(changes: StatusChange[]) {
  if (changes.length > 0) for (const listener of listeners) listener(changes)
}

function dropMessage({ seriesName, markedBookIds, unfollowed }: SeriesDropResult): string {
  const values = { series: seriesName ?? '', count: markedBookIds.length }
  if (markedBookIds.length === 0) return i18n.global.t('book.seriesDrop.unfollowed', values)
  return i18n.global.t(unfollowed ? 'book.seriesDrop.markedUnfollowed' : 'book.seriesDrop.marked', values)
}

async function undoDrop(bookId: number) {
  try {
    const res = await api(`/api/v1/books/${bookId}/series-drop`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    announce(((await res.json()) as SeriesDropUndoResult).restored)
  } catch {
    toast.error(i18n.global.t('book.seriesDrop.undoFailed'), {
      action: { label: i18n.global.t('common.retry'), onClick: () => void undoDrop(bookId) },
    })
  }
}

/**
 * Gives up on the rest of a series once one of its books is abandoned, and offers to take that
 * back. A failure stays quiet: the book itself was saved, and its page shows that.
 */
export async function dropRestOfSeries(bookId: number): Promise<void> {
  try {
    const res = await api(`/api/v1/books/${bookId}/series-drop`, { method: 'POST' })
    if (!res.ok) return
    const result = (await res.json()) as SeriesDropResult
    if (result.markedBookIds.length === 0 && !result.unfollowed) return
    announce(result.markedBookIds.map((id) => ({ bookId: id, status: 'not_interested' })))
    toast(dropMessage(result), {
      duration: UNDO_MS,
      action: { label: i18n.global.t('common.undo'), onClick: () => void undoDrop(bookId) },
    })
  } catch {
    // The abandoned book is saved either way.
  }
}

/** Shows the new statuses on books already on the page. */
export function useSeriesDropSync<T extends { id: number; readStatus?: UserBookStatus | null }>(books: Ref<T[]>): void {
  function apply(changes: StatusChange[]) {
    const statuses = new Map(changes.map((change) => [change.bookId, change.status]))
    if (!books.value.some((book) => statuses.has(book.id))) return
    const updatedAt = new Date().toISOString()
    books.value = books.value.map((book) => {
      const status = statuses.get(book.id)
      return status ? { ...book, readStatus: { status, source: 'manual', startedAt: null, finishedAt: null, updatedAt } } : book
    })
  }
  listeners.add(apply)
  if (getCurrentScope()) onScopeDispose(() => listeners.delete(apply))
}
