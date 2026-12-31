import type { DiscoverSuggestion, NewReleaseDetails, NewReleaseItem } from '@bookorbit/types'
import { createBookProviderLinks, type BookProviderLink } from '@/features/book/lib/provider-links'
import { providerIconPathSafe } from '@/features/book/lib/provider-icons'

/** A followed author's or series' new book, in the shape every Discover card and sheet takes. */
export interface ReleaseSuggestion extends DiscoverSuggestion {
  release: NewReleaseItem
  loadingDetails?: boolean
}

/** With `shape`, the book's cover of that shape is used when it has one. */
export function asReleaseSuggestion(release: NewReleaseItem, shape: DiscoverSuggestion['coverShape'] | null = null): ReleaseSuggestion {
  const own = release.coverShape ?? 'portrait'
  const other = shape && shape !== own ? release.otherCoverUrl : null
  const audible = release.providerIds.audible
  return {
    release,
    workKey: release.workKey ?? `release:${release.id}`,
    title: release.title,
    authors: release.authors,
    coverUrl: other || release.coverUrl,
    coverShape: other && shape ? shape : own,
    links: audible ? [{ source: 'audible', id: audible, url: `https://www.audible.com/pd/${encodeURIComponent(audible)}` }] : [],
    ...(release.seriesName ? { seriesName: release.seriesName } : {}),
    ...(release.seriesIndex === null ? {} : { seriesIndex: String(release.seriesIndex) }),
    releaseDate: release.releaseDate,
    narrators: [],
    reasons: [],
    score: 0,
    sourceScores: {},
  }
}

export function withDetails(item: ReleaseSuggestion, details: NewReleaseDetails | null): ReleaseSuggestion {
  if (!details) return { ...item, loadingDetails: false }
  return {
    ...item,
    loadingDetails: false,
    narrators: details.narrators,
    ...(details.description ? { description: details.description } : {}),
    ...(details.durationSeconds ? { durationSeconds: details.durationSeconds } : {}),
  }
}

export function releaseOf(item: DiscoverSuggestion): NewReleaseItem | null {
  return (item as Partial<ReleaseSuggestion>).release ?? null
}

export interface ReleaseDay {
  day: string
  ebook: boolean
  audiobook: boolean
}

/** The days a book comes out, soonest first; both formats share one when they come out together. */
export function releaseDays({ ebookDate, audiobookDate }: Pick<NewReleaseItem, 'ebookDate' | 'audiobookDate'>): ReleaseDay[] {
  return [...new Set([ebookDate, audiobookDate])]
    .filter((day): day is string => day !== null)
    .sort()
    .map((day) => ({ day, ebook: ebookDate === day, audiobook: audiobookDate === day }))
}

/** The pages of a release on the sites that reported it. */
export function releaseSiteLinks(
  { providerIds, isbn13 }: Pick<NewReleaseItem, 'providerIds' | 'isbn13'>,
  settings?: Parameters<typeof createBookProviderLinks>[1],
): BookProviderLink[] {
  const { hardcover, audible, amazon, google } = providerIds
  const links = createBookProviderLinks({ hardcover, audible, amazon, google }, settings)
  if (isbn13) {
    links.push({
      key: 'goodreads' as BookProviderLink['key'],
      label: 'Goodreads',
      url: `https://www.goodreads.com/book/isbn/${encodeURIComponent(isbn13)}`,
      iconUrl: providerIconPathSafe('goodreads'),
      fallback: 'GR',
    })
  }
  return links
}
