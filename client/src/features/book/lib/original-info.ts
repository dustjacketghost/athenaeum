import type { BookDockMetadata } from '@bookorbit/types'
import type { MetadataPatch } from '../composables/useMetadataDiff'
import { buildFileMetadataPatch } from './file-metadata-patch'
import type { FileMetadata } from '../composables/useFileMetadata'

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false
  return !Array.isArray(value) || value.length > 0
}

/**
 * Only what the original had is put back, so a detail it never carried keeps its current value. The
 * exception is a detail that belongs with one that is put back: a wrong match's ISBN-10 must not stay
 * beside the original's ISBN-13.
 */
export function buildOriginalPatch(metadata: BookDockMetadata): MetadataPatch {
  const known = Object.fromEntries(Object.entries(metadata).filter(([, value]) => hasValue(value))) as BookDockMetadata
  const patch = buildFileMetadataPatch(known as FileMetadata)
  // The library measures the length itself, over every track; the saved one is the first file's.
  delete patch.durationSeconds

  if (known.tags) patch.tags = known.tags
  if (known.originalPublishedYear) patch.originalPublishedYear = known.originalPublishedYear
  if (typeof known.abridged === 'boolean') patch.abridged = known.abridged
  // As a whole list, so no series of a wrong match stays behind the original's.
  if (known.seriesMemberships) patch.seriesMemberships = known.seriesMemberships
  else if (known.seriesName) patch.seriesMemberships = [{ seriesName: known.seriesName, seriesIndex: known.seriesIndex ?? null }]
  delete patch.seriesName
  delete patch.seriesIndex

  if (patch.isbn13 && !patch.isbn10) patch.isbn10 = null
  if (patch.isbn10 && !patch.isbn13) patch.isbn13 = null
  if (patch.publishedYear && !patch.publishedDate) patch.publishedDate = null
  return patch
}

export type OriginalDetailField =
  'title' | 'subtitle' | 'authors' | 'narrators' | 'seriesName' | 'publisher' | 'publishedDate' | 'language' | 'isbn13' | 'isbn10'

export interface OriginalDetailRow {
  field: OriginalDetailField
  value: string
}

export interface OriginalDetailFormat {
  list: (values: string[]) => string
  series: (name: string, index: string) => string
  language: (code: string) => string
}

export function originalDetailRows(metadata: BookDockMetadata, format: OriginalDetailFormat): OriginalDetailRow[] {
  const seriesText = (name: string, index: string | null | undefined) => (index ? format.series(name, index) : name)
  const memberships = metadata.seriesMemberships ?? []
  const series =
    memberships.length > 0
      ? format.list(memberships.map((membership) => seriesText(membership.seriesName, membership.seriesIndex)))
      : metadata.seriesName && seriesText(metadata.seriesName, metadata.seriesIndex)
  const rows: [OriginalDetailField, string | null | undefined][] = [
    ['title', metadata.title],
    ['subtitle', metadata.subtitle],
    ['authors', metadata.authors && format.list(metadata.authors)],
    ['narrators', metadata.narrators && format.list(metadata.narrators)],
    ['seriesName', series],
    ['publisher', metadata.publisher],
    ['publishedDate', metadata.publishedDate ?? metadata.publishedYear?.toString()],
    ['language', metadata.language && format.language(metadata.language)],
    ['isbn13', metadata.isbn13],
    ['isbn10', metadata.isbn10],
  ]
  return rows.flatMap(([field, value]) => (value ? [{ field, value }] : []))
}
