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

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);

function nameWords(text: string): string[] {
  return normalizeHubText(text)
    .split(' ')
    .filter((word) => word && !NAME_SUFFIXES.has(word));
}

/** A credit as family name, given names and suffix: "Victor Hugo", "Hugo, Victor" and "King, Martin Luther, Jr." read as expected. */
function personName(name: string): { family: string; given: string[]; suffix: string | null } {
  const suffix =
    normalizeHubText(name)
      .split(' ')
      .find((word) => NAME_SUFFIXES.has(word)) ?? null;
  const comma = name.indexOf(',');
  if (comma > 0) {
    const family = nameWords(name.slice(0, comma));
    const given = nameWords(name.slice(comma + 1));
    if (given.length > 0) return { family: family[family.length - 1] ?? '', given, suffix };
  }
  const words = nameWords(name);
  return { family: words[words.length - 1] ?? '', given: words.slice(0, -1), suffix };
}

/** Same family name, and first given names that agree, so "J. Smith" fits "John Smith" but neither "Langston Hughes" nor a bare "Hughes" fits "Ted Hughes"; a middle name either side leaves out is not held against it. */
function samePerson(a: string, b: string): boolean {
  const x = personName(a);
  const y = personName(b);
  if (!x.family || x.family !== y.family) return false;
  if (x.suffix && y.suffix && x.suffix !== y.suffix) return false;
  if (x.given.length === 0 || y.given.length === 0) return x.given.length === y.given.length;
  if (!sameGivenName(x.given[0], y.given[0])) return false;
  const [fewer, more] = x.given.length <= y.given.length ? [x.given.slice(1), y.given.slice(1)] : [y.given.slice(1), x.given.slice(1)];
  let at = 0;
  for (const name of fewer) {
    while (at < more.length && !sameGivenName(name, more[at])) at++;
    if (at === more.length) return false;
    at++;
  }
  return true;
}

/** A given name agrees with itself or with its initial. */
function sameGivenName(a: string, b: string): boolean {
  return a === b || (a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b));
}

/** The main title and, when there is one, the part before a subtitle ("Mistborn: The Final Empire"). */
function titleForms(title: string): Set<string> {
  const bare = bareTitle(title);
  const forms = new Set([normalizeHubText(bare)]);
  const main = bare.split(/\s*(?::|\s[-\u2013]\s|\u2014)\s*/u)[0];
  if (main && main !== bare) forms.add(normalizeHubText(main));
  forms.delete('');
  return forms;
}

/** Equal titles, or one is the other without its subtitle; "Dune" does not fit "Dune Messiah". */
function titleFits(ours: string, theirs: string): boolean {
  const a = normalizeHubText(bareTitle(ours));
  const b = normalizeHubText(bareTitle(theirs));
  if (!a || !b) return false;
  return a === b || titleForms(ours).has(b) || titleForms(theirs).has(a);
}

/** Both sides must name an author, and one of them must be the same person. */
export function authorsFit(ours: readonly string[], theirs: readonly string[]): boolean {
  if (ours.length === 0 || theirs.length === 0) return false;
  return ours.some((name) => theirs.some((other) => samePerson(name, other)));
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
