import type { BookDockConfidenceBreakdown, BookDockConfidencePart, BookDockMetadata } from '@bookorbit/types';

import { canonicalIsbn13, normalizeMetadataIsbn } from '../../common/text-match/isbn-normalize';
import { foldTextForComparison } from '../../common/text-match/title-match';
import { parseBookFilename } from '../metadata/lib/filename-parser';
import { isSubset, jaccard, matchTokens, normalizeVolume, readTitle, withoutAsides, type TitleReading } from './book-dock-match-title';

/**
 * Raise this in any change to what a file scores: every waiting file is then scored again once
 * after the update (`BookDockRescoreService`).
 */
export const BOOK_DOCK_MATCH_RULES_VERSION = 2;

/** How much each field matters next to the others; the ones that count are scaled to add up to 100. */
const WEIGHTS = { title: 55, authors: 30, year: 5, series: 5 };
/** Each edition of a book has its own ISBN, so two different ones say little about the book itself. */
const DIFFERENT_ISBN_PENALTY = 5;
const DIFFERENT_VOLUME_PENALTY = 20;

const PLAIN_VOLUME = /^\d+(?:\.\d+)?$/;
const PLACEHOLDER_AUTHOR = /^(?:unknown(?: author)?|various(?: authors)?|n\/?a|none)$/i;

/** What the file says about itself: its tags, or its name where it has no title tag. */
interface FileFacts {
  title: TitleReading | null;
  /** Its name read the same way, whatever the tags say, since the volume number is often only there. */
  name: TitleReading | null;
  authors: string[];
  years: number[];
  /** Everything a missing author could still be named in. */
  text: string;
}

interface FieldMatch {
  /** From 0 (nothing alike) to 1 (the same). */
  similarity: number;
  compared: boolean;
}

const NOT_COMPARED: FieldMatch = { similarity: 0, compared: false };

/**
 * Fork. The match score with its working shown. The same ISBN decides it outright; otherwise title,
 * author, year and series earn points, and a different ISBN or volume number takes some off. A year
 * or series that is missing counts neither way, but a missing title or author does cost its points:
 * the other fields alone are thin proof of the right book.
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

  const parts = toParts({
    title: matchTitle(file.title, found, [...fileSeries, ...foundSeries]),
    authors: matchAuthors(file, fetchedAuthors),
    year: matchYear(file.years, publishedYears(fetched)),
    series: matchSeries([...fileSeries, ...(file.title?.notes ?? [])], foundSeries, fileSeries.length > 0),
  });
  if (isbn === 'different') parts.push({ field: 'isbn', points: -DIFFERENT_ISBN_PENALTY, max: 0, compared: true });
  if (volumesDiffer(embedded, fetched, file, found, fileSeries, foundSeries)) {
    parts.push({ field: 'volume', points: -DIFFERENT_VOLUME_PENALTY, max: 0, compared: true });
  }

  const total = parts.reduce((sum, part) => sum + part.points, 0);
  return { kind: 'fields', parts, score: Math.min(Math.max(total, 0), 100) };
}

function toParts(matches: Record<keyof typeof WEIGHTS, FieldMatch>): BookDockConfidencePart[] {
  const yearWeight = matches.year.compared ? WEIGHTS.year : 0;
  const seriesWeight = matches.series.compared ? WEIGHTS.series : 0;
  const scale = 100 / (WEIGHTS.title + WEIGHTS.authors + yearWeight + seriesWeight);
  const authors = Math.round(WEIGHTS.authors * scale);
  const year = Math.round(yearWeight * scale);
  const series = Math.round(seriesWeight * scale);
  const max = { title: 100 - authors - year - series, authors, year, series };
  return (['title', 'authors', 'year', 'series'] as const).map((field) => ({
    field,
    points: Math.round(matches[field].similarity * max[field]),
    max: max[field],
    compared: matches[field].compared,
  }));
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
  // Reading an untagged PDF fills in a title made from its name, which drops the number in front.
  const ownTitle = embedded.title?.trim();
  const taggedTitle = ownTitle === parseBookFilename(fileName).title ? '' : ownTitle;
  const authors = realAuthors(embedded.authors);
  const authorNames = [...authors, ...fetchedAuthors];
  const source = taggedTitle || stem;
  const isAuthor = (piece: string) => {
    const tokens = authorTokens(piece);
    return (
      authorNames.map(authorTokens).some((name) => tokens.size === name.size && isSubset(tokens, name)) ||
      authorNames.some((name) => sameLetters(piece, name))
    );
  };
  const title = source ? readTitle(source, isAuthor) : null;
  const years = publishedYears(embedded);
  return {
    title,
    name: stem ? readTitle(stem, isAuthor) : null,
    authors,
    years: years.length > 0 || taggedTitle ? years : (title?.years ?? []),
    text: `${taggedTitle ?? ''} ${stem}`,
  };
}

function matchTitle(file: TitleReading | null, found: TitleReading | null, knownSeries: string[]): FieldMatch {
  if (!file || !found) return NOT_COMPARED;
  return { similarity: titleSimilarity(file, found, knownSeries), compared: true };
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

function matchAuthors(file: FileFacts, fetchedAuthors: string[]): FieldMatch {
  const found = fetchedAuthors.map(authorTokens).filter((tokens) => tokens.size > 0);
  if (found.length === 0) return NOT_COMPARED;
  if (file.authors.length === 0) {
    // The name can confirm an author but not rule one out: most file names simply leave it off.
    const words = authorTokens(file.text);
    const named = found.some((name) => isSubset(name, words) && [...name].join('').length > 3);
    return named ? { similarity: 1, compared: true } : NOT_COMPARED;
  }
  if (file.authors.some((own) => fetchedAuthors.some((name) => sameLetters(own, name)))) return { similarity: 1, compared: true };
  const similarity = Math.max(...file.authors.map(authorTokens).flatMap((own) => found.map((name) => authorSimilarity(own, name))));
  return { similarity, compared: true };
}

function authorSimilarity(own: ReadonlySet<string>, name: ReadonlySet<string>): number {
  // Some files list every author in one line, which holds the found author's whole name among others.
  if (name.size > 1 && isSubset(name, own)) return 1;
  return jaccard(own, name);
}

function matchYear(file: number[], found: number[]): FieldMatch {
  if (file.length === 0 || found.length === 0) return NOT_COMPARED;
  return { similarity: file.some((year) => found.includes(year)) ? 1 : 0, compared: true };
}

function matchSeries(file: string[], found: string[], fileNamesSeries: boolean): FieldMatch {
  if (sameSeries(file, found)) return { similarity: 1, compared: true };
  return { similarity: 0, compared: fileNamesSeries && found.length > 0 };
}

function volumesDiffer(
  embedded: BookDockMetadata,
  fetched: BookDockMetadata,
  file: FileFacts,
  found: TitleReading | null,
  fileSeries: string[],
  foundSeries: string[],
): boolean {
  const fileVolumes = plainVolumes([embedded.seriesIndex, ...(file.title?.volumes ?? []), ...(file.name?.volumes ?? [])]);
  const ownSeries = [...fileSeries, ...(file.name?.series ?? [])];
  let foundVolumes = plainVolumes([
    fetched.seriesIndex,
    fetched.comicMetadata?.issueNumber,
    ...(fetched.seriesMemberships ?? []).map((series) => series.seriesIndex),
    ...(found?.volumes ?? []),
  ]);
  if (foundVolumes.length === 0 && found && isNamedAfterSeries(found, fetched.subtitle, file, ownSeries)) foundVolumes = ['1'];
  if (fileVolumes.length === 0 || foundVolumes.length === 0) return false;
  // Two different series each count from one, so their numbers cannot be held against each other.
  if (ownSeries.length > 0 && foundSeries.length > 0 && !sameSeries(ownSeries, foundSeries)) return false;
  return !fileVolumes.some((volume) => foundVolumes.includes(volume));
}

/**
 * A found title that is only the file's series name, with no number, is the first book: "The Wandering
 * Inn" for a file of volume 2. A subtitle the file has too may name the volume, so that proves nothing.
 */
function isNamedAfterSeries(found: TitleReading, subtitle: string | null | undefined, file: FileFacts, series: string[]): boolean {
  const title = seriesTokens(found.title);
  if (!series.map(seriesTokens).some((name) => name.size === title.size && isSubset(title, name))) return false;
  const fileWords = matchTokens(file.text);
  return !present([found.second, subtitle]).some((text) => isSubset(matchTokens(text), fileWords));
}

function plainVolumes(volumes: ReadonlyArray<string | null | undefined>): string[] {
  return present(volumes).map(normalizeVolume).filter(isPlainVolume);
}

/** A range such as "1-3" covers several volumes, so it cannot disagree with one of them. */
function isPlainVolume(volume: string): boolean {
  return PLAIN_VOLUME.test(volume);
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

/** "pirate aba" and "pirateaba" are one name spaced two ways. */
function sameLetters(left: string, right: string): boolean {
  const letters = (name: string) => foldTextForComparison(name).replace(/[^\p{L}\p{M}]+/gu, '');
  return letters(left) !== '' && letters(left) === letters(right);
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
