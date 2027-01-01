import type { RouteLocationRaw } from 'vue-router'
import type { ExplicitScenePassage } from '@bookorbit/types'

/** Opens a found scene in Peek mode, so checking it leaves the reading position and status alone. Null when it has no place in the file. */
export function sceneReaderLink(bookId: number, fileId: number | null, passage: ExplicitScenePassage): RouteLocationRaw | null {
  if (!fileId || !passage.cfi) return null
  return { name: 'reader', params: { bookId, fileId }, query: { cfi: passage.cfi, mode: 'peek' } }
}
