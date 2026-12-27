import { isContentBookFile, isStoryGuideTextFormat, type BookDetail } from '@bookorbit/types'
import { hasAudioFile, hasReadAlongFile } from './file-capabilities'

export const BOOK_DETAIL_TABS = ['details', 'edit', 'files', 'chapters', 'reading-log', 'highlights', 'story'] as const

export type BookDetailTab = (typeof BOOK_DETAIL_TABS)[number]

export function normalizeBookDetailTab(value: unknown): BookDetailTab {
  if (typeof value === 'string' && BOOK_DETAIL_TABS.includes(value as BookDetailTab)) {
    return value as BookDetailTab
  }
  return 'details'
}

/** The Chapters tab has audio files to lay out, or a read-along EPUB whose narration it can list. */
export function hasChaptersTab(book: Pick<BookDetail, 'files'> | null | undefined): boolean {
  if (!book) return false
  return hasAudioFile(book.files) || hasReadAlongFile(book.files)
}

/** Fork: rescans leave these chapters alone. Narration read from a read-along EPUB has nothing to protect. */
export function hasProtectedChapters(book: Pick<BookDetail, 'files' | 'lockedFields'> | null | undefined): boolean {
  if (!book) return false
  return hasAudioFile(book.files) && book.lockedFields.includes('chapters')
}

/** Fork: the Story tab has a series to recap the earlier books of. */
export function hasSeriesRecap(book: Pick<BookDetail, 'seriesMemberships'> | null | undefined): boolean {
  return (book?.seriesMemberships ?? []).some((membership) => membership.seriesIndex !== null)
}

/** Fork: Constellations can read a story guide from the book's own ebook or a linked edition's. */
export function mayHaveStoryGuide(book: Pick<BookDetail, 'files' | 'linkedBooks'> | null | undefined): boolean {
  if (!book) return false
  return book.files.some((file) => isContentBookFile(file) && isStoryGuideTextFormat(file.format)) || (book.linkedBooks?.length ?? 0) > 0
}

/** Fork: the Story tab has a series to recap, or a story guide for Constellations. */
export function hasStoryTab(book: Pick<BookDetail, 'seriesMemberships' | 'files' | 'linkedBooks'> | null | undefined): boolean {
  return hasSeriesRecap(book) || mayHaveStoryGuide(book)
}
