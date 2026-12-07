import * as cheerio from 'cheerio';
import type { StoryGuideHubMatch } from '@bookorbit/types';

export const GUIDE_HUB_ORIGIN = 'https://guides.bookorbit.app';

/** Matches shown before a build; a book rarely has more than one entry on the hub. */
export const MAX_HUB_MATCHES = 3;

const HUB_BOOK_ID = /^[a-z0-9]{10}$/;

/** The book as this server knows it, to search the hub with and to judge what it answers. */
export interface HubLookupBook {
  title: string;
  authors: string[];
  isbns: string[];
}

export interface HubSearchBook {
  id: string;
  title: string;
  authors: string[];
  series: string | null;
  language: string;
  coverage: number;
  guides: number;
  confirmations: number;
}

/** Lower case letters and digits, words split by single spaces, accents dropped. */
export function normalizeHubText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The title without a trailing "(Series 4)" or "[Book 2]", which hub titles often carry. */
function bareTitle(title: string): string {
  return title.replace(/\s*[([][^)\]]*[)\]]\s*$/u, '').trim() || title.trim();
}

/** The words a person would type to find the book: its bare title and first author. */
export function hubSearchQuery(book: HubLookupBook): string {
  return [bareTitle(book.title), book.authors[0] ?? ''].join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function hubSearchUrl(query: string): string {
  return `${GUIDE_HUB_ORIGIN}/search?${new URLSearchParams({ q: query }).toString()}`;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function parseBook(value: unknown): HubSearchBook | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Record<string, unknown>;
  const id = text(entry.id);
  const title = text(entry.title);
  if (!id || !HUB_BOOK_ID.test(id) || !title) return null;
  const authors = Array.isArray(entry.authors) ? entry.authors.map(text).filter((name): name is string => name !== null) : [];
  return {
    id,
    title,
    authors,
    series: text(entry.series),
    language: text(entry.language) ?? '',
    coverage: Math.min(100, count(entry.coverage)),
    guides: count(entry.guides),
    confirmations: count(entry.confirmations),
  };
}

/**
 * The books of a hub search page. The hub has no API: each page carries what it shows as JSON in
 * the `data-page` attribute of `#app`. Returns null when the page is not a search page.
 */
export function parseHubSearchPage(html: string): HubSearchBook[] | null {
  const raw = cheerio.load(html)('#app').attr('data-page');
  if (!raw) return null;
  let page: unknown;
  try {
    page = JSON.parse(raw);
  } catch {
    return null;
  }
  const data = (page as { page?: unknown; data?: { books?: unknown } } | null) ?? null;
  if (data?.page !== 'search' || !Array.isArray(data.data?.books)) return null;
  return data.data.books.map(parseBook).filter((book): book is HubSearchBook => book !== null);
}

function surname(name: string): string {
  const words = normalizeHubText(name).split(' ');
  return words[words.length - 1] ?? '';
}

function titleFits(ours: string, theirs: string): boolean {
  const a = normalizeHubText(bareTitle(ours));
  const b = normalizeHubText(bareTitle(theirs));
  if (!a || !b) return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

/** Credits are written "Victor Hugo" or "Hugo, Victor": a surname among the other side's words is enough. */
function authorsFit(ours: readonly string[], theirs: readonly string[]): boolean {
  if (ours.length === 0 || theirs.length === 0) return true;
  const words = new Set(theirs.flatMap((name) => normalizeHubText(name).split(' ')).filter(Boolean));
  return ours.some((name) => words.has(surname(name)));
}

/** A search by words also finds other books of the author or series: keep the ones that are this book. */
export function sameBook(book: HubLookupBook, found: HubSearchBook): boolean {
  return titleFits(book.title, found.title) && authorsFit(book.authors, found.authors);
}

export function toHubMatch(found: HubSearchBook): StoryGuideHubMatch {
  return {
    id: found.id,
    title: found.title,
    authors: found.authors,
    series: found.series,
    language: found.language,
    coverage: found.coverage,
    guides: found.guides,
    confirmations: found.confirmations,
    url: `${GUIDE_HUB_ORIGIN}/books/${found.id}`,
  };
}
