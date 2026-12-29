import type { BookDockConfidenceBreakdown, BookDockConfidencePart, BookDockMetadata } from '@bookorbit/types';

import { canonicalIsbn13, normalizeMetadataIsbn } from '../../common/text-match/isbn-normalize';
import { foldTextForComparison } from '../../common/text-match/title-match';
import { isSubset, jaccard, matchTokens, normalizeVolume, readTitle, withoutAsides, type TitleReading } from './book-dock-match-title';

/**
 * Raise this in any change to what a file scores: every waiting file is then scored again once
 * after the update (`BookDockRescoreService`).
 */
export const BOOK_DOCK_MATCH_RULES_VERSION = 1;

const TITLE_POINTS = 55;
const AUTHOR_POINTS = 30;
const YEAR_POINTS = 10;
const SERIES_POINTS = 5;
/** Each edition of a book has its own ISBN, so two different ones say little about the book itself. */
const DIFFERENT_ISBN_PENALTY = 5;
const DIFFERENT_VOLUME_PENALTY = 20;

const PLACEHOLDER_AUTHOR = /^(?:unknown(?: author)?|various(?: authors)?|n\/?a|none)$/i;

/** What the file says about itself: its tags, or its name where it has no title tag. */
interface FileFacts {
  title: TitleReading | null;
  authors: string[];
  years: number[];
  /** Everything a missing author could still be named in. */
  text: string;
}

/**
 * Fork. The match score with its working shown. The same ISBN decides it outright; otherwise title,
 * author, year and series earn points, and a different ISBN or volume number takes some off.
 */
export function computeConfidenceBreakdown(embedded: BookDockMetadata, fetched: BookDockMetadata, fileName = ''): BookDockConfidenceBreakdown {
  const isbn = compareIsbns(embedded, fetched);
  if (isbn === 'isbn13') return { kind: 'isbn', match: 'isbn13', score: 95 };
  if (isbn === 'isbn10') return { kind: 'isbn', match: 'isbn10', score: 90 };

  const fetchedAuthors = realAuthors(fetched.authors);
  const file = readFile(embedded, fileName, fetchedAuthors);
  const found = fetched.title ? readTitle(fetched.title) : null;
  const fileSeries = present([embedded.seriesName, ...(file.title?.series ?? [])]);
  const foundSeries = present([
    fetched.seriesName,
    ...(fetched.seriesMemberships ?? []).map((series) => series.seriesName),
    ...(found?.series ?? []),
  ]);

  const parts: BookDockConfidencePart[] = [
    scoreTitle(file.title, found, [...fileSeries, ...foundSeries]),
    scoreAuthors(file, fetchedAuthors),
    scoreYear(file.years, publishedYears(fetched)),
    scoreSeries([...fileSeries, ...(file.title?.notes ?? [])], foundSeries, fileSeries.length > 0),
  ];
  if (isbn === 'different') parts.push({ field: 'isbn', points: -DIFFERENT_ISBN_PENALTY, max: 0, compared: true });
  if (volumesDiffer(embedded, fetched, file.title, found, fileSeries, foundSeries)) {
    parts.push({ field: 'volume', points: -DIFFERENT_VOLUME_PENALTY, max: 0, compared: true });
  }

  const total = parts.reduce((sum, part) => sum + part.points, 0);
  return { kind: 'fields', parts, score: Math.min(Math.max(total, 0), 100) };
}

function compareIsbns(embedded: BookDockMetadata, fetched: BookDockMetadata): 'isbn13' | 'isbn10' | 'different' | null {
  const embedded13 = normalizeMetadataIsbn(embedded.isbn13);
  const embedded10 = normalizeMetadataIsbn(embedded.isbn10);
  const fetched13 = normalizeMetadataIsbn(fetched.isbn13);
  const fetched10 = normalizeMetadataIsbn(fetched.isbn10);
  if (embedded13 && embedded13 === fetched13) return 'isbn13';
  if (embedded10 && embedded10 === fetched10) return 'isbn10';

  // A made-up or mistyped ISBN is no evidence either way, so only valid ones can differ.
  const file = canonicalIsbn13(embedded13) ?? canonicalIsbn13(embedded10);
  const found = canonicalIsbn13(fetched13) ?? canonicalIsbn13(fetched10);
  if (!file || !found) return null;
  return file === found ? 'isbn10' : 'different';
}

function readFile(embedded: BookDockMetadata, fileName: string, fetchedAuthors: string[]): FileFacts {
  const stem = fileName.replace(/\.[A-Za-z0-9]{2,5}$/, '');
  const taggedTitle = embedded.title?.trim();
  const authors = realAuthors(embedded.authors);
  const authorNames = [...authors, ...fetchedAuthors].map(authorTokens);
  const source = taggedTitle || stem;
  const isAuthor = (piece: string) => {
    const tokens = authorTokens(piece);
    return authorNames.some((name) => tokens.size === name.size && isSubset(tokens, name));
  };
  const title = source ? readTitle(source, isAuthor) : null;
  const years = publishedYears(embedded);
  return {
    title,
    authors,
    years: years.length > 0 || taggedTitle ? years : (title?.years ?? []),
    text: `${taggedTitle ?? ''} ${stem}`,
  };
}

function scoreTitle(file: TitleReading | null, found: TitleReading | null, knownSeries: string[]): BookDockConfidencePart {
  if (!file || !found) return { field: 'title', points: 0, max: TITLE_POINTS, compared: false };
  return { field: 'title', points: Math.round(titleSimilarity(file, found, knownSeries) * TITLE_POINTS), max: TITLE_POINTS, compared: true };
}

/**
 * How alike two titles are with subtitles left out. A series named in front of the title on one side
 * only is not a difference: "Harry Potter - 4 - The Goblet of Fire" is "Harry Potter and the Goblet
 * of Fire". It is never added to both sides, which would make two books of one series look alike.
 */
function titleSimilarity(left: TitleReading, right: TitleReading, knownSeries: string[]): number {
  const series = knownSeries.map(seriesTokens);
  const a = titleAndPrefix(left, series);
  const b = titleAndPrefix(right, series);
  const prefixes = [...series, ...present([a.prefix, b.prefix]).map(matchTokens)];

  let best = compareWithPrefixes(a.title, b.title, prefixes);
  if (a.maybeTitle && !b.maybeTitle) best = Math.max(best, jaccard(matchTokens(a.maybeTitle), matchTokens(b.title)));
  if (b.maybeTitle && !a.maybeTitle) best = Math.max(best, jaccard(matchTokens(b.maybeTitle), matchTokens(a.title)));
  return best;
}

/** "Dune: House Atreides" names a series and then the title; "The Hobbit: There and Back Again" a title and its subtitle. */
function titleAndPrefix(
  reading: TitleReading,
  series: ReadonlyArray<ReadonlySet<string>>,
): { title: string; prefix: string | null; maybeTitle: string | null } {
  const first = seriesTokens(reading.title);
  if (reading.second && series.some((name) => name.size === first.size && isSubset(first, name))) {
    return { title: reading.second, prefix: reading.title, maybeTitle: reading.title };
  }
  return { title: reading.title, prefix: reading.prefix, maybeTitle: null };
}

function compareWithPrefixes(left: string, right: string, prefixes: ReadonlyArray<ReadonlySet<string>>): number {
  const a = matchTokens(left);
  const b = matchTokens(right);
  return prefixes.reduce(
    (best, prefix) => Math.max(best, jaccard(new Set([...prefix, ...a]), b), jaccard(a, new Set([...prefix, ...b]))),
    jaccard(a, b),
  );
}

function scoreAuthors(file: FileFacts, fetchedAuthors: string[]): BookDockConfidencePart {
  const part = { field: 'authors', max: AUTHOR_POINTS } as const;
  const found = fetchedAuthors.map(authorTokens).filter((tokens) => tokens.size > 0);
  if (found.length === 0) return { ...part, points: 0, compared: false };
  if (file.authors.length === 0) {
    // The name can confirm an author but not rule one out: most file names simply leave it off.
    const words = authorTokens(file.text);
    const named = found.some((name) => isSubset(name, words) && [...name].join('').length > 3);
    return { ...part, points: named ? AUTHOR_POINTS : 0, compared: named };
  }
  const best = Math.max(...file.authors.map(authorTokens).flatMap((own) => found.map((name) => authorSimilarity(own, name))));
  return { ...part, points: Math.round(best * AUTHOR_POINTS), compared: true };
}

function authorSimilarity(own: ReadonlySet<string>, name: ReadonlySet<string>): number {
  // Some files list every author in one line, which holds the found author's whole name among others.
  if (name.size > 1 && isSubset(name, own)) return 1;
  return jaccard(own, name);
}

function scoreYear(file: number[], found: number[]): BookDockConfidencePart {
  const compared = file.length > 0 && found.length > 0;
  return { field: 'year', points: compared && file.some((year) => found.includes(year)) ? YEAR_POINTS : 0, max: YEAR_POINTS, compared };
}

function scoreSeries(file: string[], found: string[], fileNamesSeries: boolean): BookDockConfidencePart {
  const agrees = sameSeries(file, found);
  return { field: 'series', points: agrees ? SERIES_POINTS : 0, max: SERIES_POINTS, compared: agrees || (fileNamesSeries && found.length > 0) };
}

function volumesDiffer(
  embedded: BookDockMetadata,
  fetched: BookDockMetadata,
  file: TitleReading | null,
  found: TitleReading | null,
  fileSeries: string[],
  foundSeries: string[],
): boolean {
  const fileVolumes = present([embedded.seriesIndex, ...(file?.volumes ?? [])]).map(normalizeVolume);
  const foundVolumes = present([
    fetched.seriesIndex,
    fetched.comicMetadata?.issueNumber,
    ...(fetched.seriesMemberships ?? []).map((series) => series.seriesIndex),
    ...(found?.volumes ?? []),
  ]).map(normalizeVolume);
  if (fileVolumes.length === 0 || foundVolumes.length === 0) return false;
  // Two different series each count from one, so their numbers cannot be held against each other.
  if (fileSeries.length > 0 && foundSeries.length > 0 && !sameSeries(fileSeries, foundSeries)) return false;
  return !fileVolumes.some((volume) => foundVolumes.includes(volume));
}

function sameSeries(left: string[], right: string[]): boolean {
  const others = right.map(seriesTokens);
  return left.map(seriesTokens).some((a) => others.some((b) => isSubset(a, b) || isSubset(b, a) || jaccard(a, b) >= 0.5));
}

function seriesTokens(name: string): Set<string> {
  return matchTokens(withoutAsides(name).replace(/\s+(?:series|saga|trilogy)$/i, ''));
}

/** "Last, First" and "First Last" hold the same words, and "J. K." and "J.K." the same initials. */
function authorTokens(name: string): Set<string> {
  const words = foldTextForComparison(name)
    .replace(/(?<=(?:^|[^\p{L}])\p{L})\.?\s*(?=\p{L}(?:\.|\s|$))/gu, '')
    .replace(/['’.]/g, '')
    .replace(/[^\p{L}\p{M}]+/gu, ' ')
    .split(' ')
    .filter(Boolean);
  const significant = words.filter((word) => word.length > 1);
  return new Set(significant.length > 0 ? significant : words);
}

function realAuthors(authors: readonly string[] | null | undefined): string[] {
  return present(authors ?? []).filter((author) => !PLACEHOLDER_AUTHOR.test(author.trim()));
}

function publishedYears(metadata: BookDockMetadata): number[] {
  return [metadata.publishedYear, metadata.originalPublishedYear].filter((year): year is number => Boolean(year));
}

function present(values: ReadonlyArray<string | null | undefined>): string[] {
  return values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
}
