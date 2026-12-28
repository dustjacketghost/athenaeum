import { normalizeWorkToken, SERIES_SITE_IDS_LIMIT, type MetadataCandidate, type SeriesBookItem } from '@bookorbit/types'

/** A series to look up, and the book of it someone just requested or is looking at. */
export interface SeriesTarget {
  name: string
  author?: string | null
  /** Site ids of that book, so its series is found by id where the sites name it differently. */
  hardcoverIds?: string[]
  audibleAsins?: string[]
  title?: string | null
  seriesIndex?: number | null
}

export interface SeriesPlace {
  /** The requested book in the list, or null when the list does not hold it. */
  key: string | null
  /** Its number in the series, or null when neither the list nor the request knows it. */
  position: number | null
  /** Books before it that are neither in the library nor requested, in any format. */
  earlier: SeriesBookItem[]
  /** Nothing in the list comes before it. */
  first: boolean
}

/** A title without its subtitle and bracketed notes, which the sites do not agree on. */
function shortTitle(title: string): string {
  return title.replace(/[([][^)\]]*[)\]]/g, ' ').split(/:|\s-\s/)[0] ?? ''
}

function onlyMatch(books: readonly SeriesBookItem[], matches: (book: SeriesBookItem) => boolean): SeriesBookItem | undefined {
  const found = books.filter(matches)
  return found.length === 1 ? found[0] : undefined
}

/** Books of a series can share everything before the colon, so a match has to be the only one. */
function findRequested(books: readonly SeriesBookItem[], target: SeriesTarget): SeriesBookItem | undefined {
  const sameTitle = (read: (title: string) => string) => {
    const wanted = normalizeWorkToken(read(target.title ?? ''))
    return wanted ? onlyMatch(books, (book) => normalizeWorkToken(read(book.title)) === wanted) : undefined
  }
  return (
    sameTitle((title) => title) ??
    sameTitle(shortTitle) ??
    (target.seriesIndex == null ? undefined : onlyMatch(books, (book) => book.seriesIndex === target.seriesIndex))
  )
}

/** Where the requested book sits in the list. The list's own numbering wins over the one the request came with. */
export function placeInSeries(books: readonly SeriesBookItem[], target: SeriesTarget | null): SeriesPlace {
  const own = target ? findRequested(books, target) : undefined
  const position = own?.seriesIndex ?? target?.seriesIndex ?? null
  if (position === null) return { key: own?.key ?? null, position, earlier: [], first: false }

  const before = books.filter((book) => book.key !== own?.key && book.seriesIndex !== null && book.seriesIndex < position)
  return {
    key: own?.key ?? null,
    position,
    earlier: before.filter((book) => book.status === 'missing' && book.ownedBookId === null && book.requestId === null),
    first: before.length === 0,
  }
}

function idsFrom(candidates: readonly MetadataCandidate[], providers: readonly string[]): string[] {
  const ids = candidates.filter((candidate) => providers.includes(candidate.provider)).map((candidate) => candidate.providerId)
  return [...new Set(ids.filter(Boolean))].slice(0, SERIES_SITE_IDS_LIMIT)
}

/**
 * The series of a requested search result. Another site's record of the same book can name the
 * series when the chosen one does not.
 */
export function seriesTargetOf(chosen: MetadataCandidate, candidates: readonly MetadataCandidate[]): SeriesTarget | null {
  const named = [chosen, ...candidates].find((candidate) => candidate.seriesName?.trim())
  if (!named?.seriesName) return null
  const index = Number.parseFloat(String(named.seriesIndex ?? ''))
  return {
    name: named.seriesName.trim(),
    author: chosen.authors?.[0] ?? named.authors?.[0] ?? null,
    title: chosen.title ?? named.title ?? null,
    seriesIndex: Number.isFinite(index) ? index : null,
    hardcoverIds: idsFrom([chosen, ...candidates], ['hardcover']),
    audibleAsins: idsFrom([chosen, ...candidates], ['audible', 'audnexus']),
  }
}
