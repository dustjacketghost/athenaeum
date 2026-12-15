import {
  isValidSeriesIndex,
  type BookDockMetadata,
  type BookMetadataLockField,
  type ComicMetadataFields,
  type CustomMetadataPrimitiveValue,
  type MetadataSeriesMembership,
} from '@bookorbit/types'
import type { EditableSeriesMembership } from '@/features/book/composables/useMetadataEditor'
import { PROVIDER_ID_FIELDS, type ProviderIdFormField } from '@/features/book/lib/provider-id-fields'

export const COMIC_LIST_FIELDS = [
  'storyArcs',
  'pencillers',
  'inkers',
  'colorists',
  'letterers',
  'coverArtists',
  'characters',
  'teams',
  'locations',
] as const
export type ComicListField = (typeof COMIC_LIST_FIELDS)[number]

/** Every field the Book Dock editor shows, in the shapes its controls edit. */
export interface BookDockEditorForm {
  title: string
  subtitle: string
  authors: string[]
  narrators: string[]
  seriesMemberships: EditableSeriesMembership[]
  publisher: string
  editionName: string
  language: string
  genres: string[]
  tags: string[]
  description: string
  publishedDate: string
  publishedYear: number | null
  originalPublishedYear: number | null
  pageCount: number | null
  isbn13: string
  isbn10: string
  durationSeconds: number | null
  abridged: boolean | null
  explicit: boolean | null
  ageGroupId: number | null
  rating: number | null
  providerIds: Record<ProviderIdFormField, string>
  externalProviderIds: Record<string, string>
  comicIssueNumber: string
  comicVolumeName: string
  comicLists: Record<ComicListField, string[]>
  customMetadata: Record<number, CustomMetadataPrimitiveValue>
  lockedFields: BookMetadataLockField[]
}

export function formFromMetadata(m: BookDockMetadata): BookDockEditorForm {
  const providerIds = Object.fromEntries(PROVIDER_ID_FIELDS.map(({ field }) => [field, m[field] ?? ''])) as Record<ProviderIdFormField, string>
  const comic = m.comicMetadata ?? {}
  return {
    title: m.title ?? '',
    subtitle: m.subtitle ?? '',
    authors: [...(m.authors ?? [])],
    narrators: [...(m.narrators ?? [])],
    seriesMemberships: seriesFromMetadata(m),
    publisher: m.publisher ?? '',
    editionName: m.editionName ?? '',
    language: m.language ?? '',
    genres: [...(m.genres ?? [])],
    tags: [...(m.tags ?? [])],
    description: m.description ?? '',
    publishedDate: m.publishedDate ?? '',
    publishedYear: m.publishedYear ?? null,
    originalPublishedYear: m.originalPublishedYear ?? null,
    pageCount: m.pageCount ?? null,
    isbn13: m.isbn13 ?? '',
    isbn10: m.isbn10 ?? '',
    durationSeconds: m.durationSeconds ?? null,
    abridged: m.abridged ?? null,
    explicit: m.explicit ?? null,
    ageGroupId: m.ageGroupId ?? null,
    rating: m.rating ?? null,
    providerIds,
    externalProviderIds: Object.fromEntries(Object.entries(m.externalProviderIds ?? {}).filter((entry): entry is [string, string] => !!entry[1])),
    comicIssueNumber: comic.issueNumber ?? '',
    comicVolumeName: comic.volumeName ?? '',
    comicLists: Object.fromEntries(COMIC_LIST_FIELDS.map((field) => [field, [...(comic[field] ?? [])]])) as Record<ComicListField, string[]>,
    customMetadata: Object.fromEntries((m.customMetadata ?? []).map(({ fieldId, value }) => [fieldId, value])),
    lockedFields: [...(m.lockedFields ?? [])],
  }
}

function seriesFromMetadata(m: BookDockMetadata): EditableSeriesMembership[] {
  const memberships: MetadataSeriesMembership[] = m.seriesMemberships?.length
    ? m.seriesMemberships
    : m.seriesName?.trim()
      ? [{ seriesName: m.seriesName, seriesIndex: m.seriesIndex ?? null }]
      : []
  return memberships.map((membership) => ({
    seriesName: membership.seriesName,
    seriesIndex: membership.seriesIndex ?? null,
    expectedBookCount: null,
    ...(membership.newSeries ? { newSeries: true } : membership.seriesId != null ? { seriesId: membership.seriesId } : {}),
  }))
}

/** True when a series number can't be saved, which holds the save back until it is fixed. */
export function hasInvalidSeriesIndex(form: BookDockEditorForm): boolean {
  return form.seriesMemberships.some(
    (membership) => membership.seriesIndex !== null && membership.seriesIndex !== '' && !isValidSeriesIndex(membership.seriesIndex),
  )
}

/**
 * The record the Book Dock saves: `base` carries what the editor does not show (chapters, covers,
 * site ratings, the rating's owner), and the form wins for everything it does.
 */
export function metadataFromForm(form: BookDockEditorForm, base: BookDockMetadata): BookDockMetadata {
  const series = toSeriesMemberships(form.seriesMemberships)
  const comicMetadata = toComicMetadata(form)
  const custom = Object.entries(form.customMetadata)
    .filter(([, value]) => value !== null && value !== '')
    .map(([fieldId, value]) => ({ fieldId: Number(fieldId), value }))
  const externalProviderIds = Object.fromEntries(
    Object.entries(form.externalProviderIds)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value !== ''),
  )
  const providerIds = Object.fromEntries(PROVIDER_ID_FIELDS.map(({ field }) => [field, text(form.providerIds[field])]))

  return {
    ...base,
    ...providerIds,
    title: text(form.title),
    subtitle: text(form.subtitle),
    authors: cleanList(form.authors),
    narrators: cleanList(form.narrators),
    description: text(form.description),
    publisher: text(form.publisher),
    publishedDate: text(form.publishedDate),
    publishedYear: wholeYear(form.publishedYear),
    editionName: text(form.editionName),
    originalPublishedYear: wholeYear(form.originalPublishedYear),
    language: text(form.language),
    pageCount: wholeCount(form.pageCount),
    isbn13: text(form.isbn13),
    isbn10: text(form.isbn10),
    seriesName: series[0]?.seriesName,
    seriesIndex: series[0]?.seriesIndex ?? undefined,
    seriesMemberships: series.length > 0 ? series : undefined,
    genres: cleanList(form.genres),
    tags: cleanList(form.tags),
    durationSeconds: wholeCount(form.durationSeconds),
    abridged: form.abridged ?? undefined,
    explicit: form.explicit ?? undefined,
    ageGroupId: form.ageGroupId ?? undefined,
    rating: form.rating ?? undefined,
    ratingUserId: form.rating == null ? undefined : base.ratingUserId,
    externalProviderIds: Object.keys(externalProviderIds).length > 0 ? externalProviderIds : undefined,
    comicMetadata,
    customMetadata: custom.length > 0 ? custom : undefined,
    lockedFields: form.lockedFields.length > 0 ? [...form.lockedFields] : undefined,
  }
}

function toSeriesMemberships(rows: readonly EditableSeriesMembership[]): MetadataSeriesMembership[] {
  const seen = new Set<string>()
  const out: MetadataSeriesMembership[] = []
  for (const row of rows) {
    const seriesName = row.seriesName.trim()
    if (!seriesName || seen.has(seriesName.toLowerCase())) continue
    seen.add(seriesName.toLowerCase())
    const index = row.seriesIndex?.trim()
    out.push({
      seriesName,
      seriesIndex: index && isValidSeriesIndex(index) ? index : null,
      ...(row.newSeries ? { newSeries: true } : row.seriesId != null ? { seriesId: row.seriesId } : {}),
    })
  }
  return out
}

function toComicMetadata(form: BookDockEditorForm): ComicMetadataFields | undefined {
  const comic: ComicMetadataFields = {}
  if (form.comicIssueNumber.trim()) comic.issueNumber = form.comicIssueNumber.trim()
  if (form.comicVolumeName.trim()) comic.volumeName = form.comicVolumeName.trim()
  for (const field of COMIC_LIST_FIELDS) {
    const values = cleanList(form.comicLists[field])
    if (values.length > 0) comic[field] = values
  }
  return Object.keys(comic).length > 0 ? comic : undefined
}

/** A year the server stores (1000 to 2200). One still being typed is left out rather than refused. */
function wholeYear(value: number | null): number | undefined {
  return value !== null && Number.isInteger(value) && value >= 1000 && value <= 2200 ? value : undefined
}

function wholeCount(value: number | null): number | undefined {
  return value !== null && Number.isInteger(value) && value >= 0 ? value : undefined
}

function text(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function cleanList(values: readonly string[]): string[] {
  const seen = new Set<string>()
  return values
    .map((value) => value.trim())
    .filter((value) => {
      const key = value.toLowerCase()
      if (!value || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
