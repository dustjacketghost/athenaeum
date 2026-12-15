import {
  AUDIOBOOKDB_PROVIDER_KEY,
  parseSeriesIndex,
  type MetadataCandidate,
  type MetadataProviderKey,
  type MetadataSeriesMembership,
} from '@bookorbit/types';

import { parsePublishedDateKey, publishedYearFromDateKey } from '../../../../common/utils/published-date.utils';
import { sanitizeDescriptionHtml } from '../../../../common/utils/description-html.utils';
import type { AbdbBook, AbdbCredit, AbdbImage, AbdbNamed, AbdbRelease } from './audiobookdb.types';

export const AUDIOBOOKDB_SITE_URL = 'https://audiobookdb.org';
const IMAGE_HOST = 'cdn.audiobookdb.org';
const MAX_DESCRIPTION_INPUT = 200_000;

const LANGUAGE_CODES: Partial<Record<string, string>> = {
  english: 'en',
  german: 'de',
  french: 'fr',
  spanish: 'es',
  italian: 'it',
  portuguese: 'pt',
  dutch: 'nl',
  swedish: 'sv',
  danish: 'da',
  norwegian: 'no',
  finnish: 'fi',
  polish: 'pl',
  russian: 'ru',
  japanese: 'ja',
  chinese: 'zh',
  korean: 'ko',
};

export function audiobookDbReleaseUrl(releaseId: string): string {
  return `${AUDIOBOOKDB_SITE_URL}/releases/${encodeURIComponent(releaseId)}`;
}

/**
 * One release of a book as a candidate. Ids are release ids: a release is one recording, with its
 * own narrators, publisher and date, which is what an audiobook file in a library is.
 */
export function mapAudiobookDbRelease(book: AbdbBook, release: AbdbRelease): MetadataCandidate | null {
  const providerId = text(release.id);
  const title = text(book.title);
  if (!providerId || !title) return null;

  const publishedDate = parsePublishedDateKey(isoDate(release.releaseDate));
  const seriesMemberships = seriesEntries(book);
  const firstSeries = seriesMemberships[0];

  return {
    provider: AUDIOBOOKDB_PROVIDER_KEY as MetadataProviderKey,
    providerId,
    title,
    subtitle: text(book.subtitle),
    authors: nonEmpty(creditNames(list(book.people), 'Author')),
    narrators: nonEmpty(creditNames(list(release.people), 'Narrator')),
    description: description(book.description),
    publisher: publisherName(release),
    publishedDate,
    publishedYear: publishedDate ? publishedYearFromDateKey(publishedDate) : undefined,
    language: languageCode(release.language?.name),
    genres: nonEmpty(dedupe(list(book.genres).map((genre) => text(genre?.title) ?? text(genre?.name)))),
    seriesName: firstSeries?.seriesName,
    seriesIndex: firstSeries?.seriesIndex ?? undefined,
    seriesMemberships: nonEmpty(seriesMemberships),
    coverUrl: coverUrl([release.coverImage, release.image, ...list(release.images), book.coverImage, book.image, ...list(book.images)]),
    coverShape: 'square',
    sourceUrl: audiobookDbReleaseUrl(providerId),
    mediaKind: 'audiobook',
  };
}

/** A book's releases that belong to it, in AudiobookDB's order, without repeats. */
export function releasesOf(book: AbdbBook): AbdbRelease[] {
  const bookId = text(book.id);
  const seen = new Set<string>();
  const releases: AbdbRelease[] = [];
  for (const release of list(book.releases)) {
    const id = text(release?.id);
    if (!id || seen.has(id)) continue;
    const parent = text(release.book?.id);
    if (parent && bookId && parent !== bookId) continue;
    seen.add(id);
    releases.push(release);
  }
  return releases;
}

function creditNames(people: AbdbCredit[], role: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const credit of people) {
    if (credit?.role?.name !== role) continue;
    const name = text(credit.person?.name);
    if (!name) continue;
    const key = text(credit.person?.id) ?? name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function publisherName(release: AbdbRelease): string | undefined {
  const candidates: (AbdbNamed | null | undefined)[] = [...list(release.publishers), release.publisher];
  for (const publisher of candidates) {
    const name = text(publisher?.creditedName) ?? text(publisher?.name);
    if (name) return name;
  }
  return undefined;
}

function seriesEntries(book: AbdbBook): MetadataSeriesMembership[] {
  return list(book.series).flatMap((entry) => {
    const seriesName = text(entry?.series?.title);
    if (!seriesName) return [];
    const position = entry.position;
    const seriesIndex = position && position.status !== 'absent' ? parseSeriesIndex(text(position.label)) : null;
    return [seriesIndex ? { seriesName, seriesIndex } : { seriesName }];
  });
}

/**
 * AudiobookDB serves sized copies under each image's address; the bare address is not an image.
 * Only its own image host is trusted, since the address comes from the API.
 */
function coverUrl(images: (AbdbImage | null | undefined)[]): string | undefined {
  for (const image of images) {
    const raw = text(image?.url);
    if (!raw) continue;
    const base = /^https?:\/\//i.test(raw) ? raw : `https://${IMAGE_HOST}/${raw.replace(/^\/+/, '')}`;
    let url: URL;
    try {
      url = new URL(base.replace(/\/+$/, ''));
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== IMAGE_HOST) continue;
    url.pathname = url.pathname.replace(/\/(small|medium|large)\.jpg$/i, '') + '/large.jpg';
    return url.toString();
  }
  return undefined;
}

function description(value: string | null | undefined): string | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  return sanitizeDescriptionHtml(raw.slice(0, MAX_DESCRIPTION_INPUT));
}

function languageCode(name: string | null | undefined): string | undefined {
  const value = text(name);
  if (!value) return undefined;
  const key = value.toLowerCase();
  if (/^[a-z]{2}$/.test(key)) return key;
  return LANGUAGE_CODES[key] ?? value;
}

function isoDate(value: string | null | undefined): string | undefined {
  return /^(\d{4}-\d{2}-\d{2})/.exec(text(value) ?? '')?.[1];
}

/** AudiobookDB omits empty relations; anything that is not a list is treated as none. */
function list<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function dedupe(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== undefined))];
}

function nonEmpty<T>(values: T[]): T[] | undefined {
  return values.length > 0 ? values : undefined;
}
