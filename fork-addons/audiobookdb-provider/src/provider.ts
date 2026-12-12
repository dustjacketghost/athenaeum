import { UpstreamError, type AudiobookDbClient } from './audiobookdb-client.ts';
import type { AbdbBook } from './audiobookdb-types.ts';
import { releasesOf, toProviderBook, type ProviderBook } from './mapper.ts';

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 20;
/** Each book costs one more AudiobookDB call, so only the best few are opened. */
const MAX_BOOKS_OPENED = 5;
/** A book with many recordings would otherwise crowd out every other match. */
const MAX_RELEASES_PER_BOOK = 4;
const MIN_QUERY_LENGTH = 3;
const BOOK_CACHE_TTL_MS = 10 * 60 * 1000;
const BOOK_CACHE_MAX = 200;

export interface SearchInput {
  query: string;
  author: string | null;
  limit: number;
}

export interface SearchResult {
  matches: ProviderBook[];
  partial: boolean;
}

export class AudiobookDbProvider {
  private readonly client: AudiobookDbClient;
  private readonly books = new Map<string, { book: AbdbBook | null; expiresAt: number }>();

  constructor(client: AudiobookDbClient) {
    this.client = client;
  }

  async search(input: SearchInput, authorization: string | null): Promise<SearchResult> {
    const query = input.query.trim();
    if (query.length < MIN_QUERY_LENGTH) return { matches: [], partial: false };
    const author = primaryAuthor(input.author);

    let hits = await this.client.searchBooks(query, author, authorization);
    // The author filter wants AudiobookDB's spelling of the name, so a miss is retried on the title alone.
    if (hits.length === 0 && author) hits = await this.client.searchBooks(query, null, authorization);

    const ids = [...new Set(hits.map((hit) => (typeof hit?.id === 'string' ? hit.id.trim() : '')).filter(Boolean))].slice(
      0,
      Math.min(input.limit, MAX_BOOKS_OPENED),
    );

    const matches: ProviderBook[] = [];
    let partial = false;
    for (const id of ids) {
      let book: AbdbBook | null;
      try {
        book = await this.book(id, authorization);
      } catch (error) {
        if (matches.length === 0 || (error instanceof UpstreamError && error.status === 429)) throw error;
        partial = true;
        break;
      }
      if (!book) continue;
      for (const release of releasesOf(book).slice(0, MAX_RELEASES_PER_BOOK)) {
        const match = toProviderBook(book, release);
        if (match) matches.push(match);
      }
      if (matches.length >= input.limit) break;
    }
    return { matches: matches.slice(0, input.limit), partial };
  }

  /** A release by the id an earlier search gave, or null when it no longer exists. */
  async lookup(releaseId: string, authorization: string | null): Promise<ProviderBook | null> {
    const release = await this.client.release(releaseId, authorization);
    if (!release) return null;
    const bookId = typeof release.book?.id === 'string' ? release.book.id.trim() : '';
    if (!bookId) return null;
    const book = await this.book(bookId, authorization);
    if (!book) return null;
    // A merged book redirects to the surviving one, whose id then differs from the release's record.
    const listed = releasesOf(book).find((candidate) => candidate.id === releaseId);
    return toProviderBook(book, { ...listed, ...definedFields(release), id: releaseId });
  }

  private async book(id: string, authorization: string | null): Promise<AbdbBook | null> {
    const now = Date.now();
    const cached = this.books.get(id);
    if (cached && cached.expiresAt > now) return cached.book;
    const book = await this.client.book(id, authorization);
    this.books.delete(id);
    this.books.set(id, { book, expiresAt: now + BOOK_CACHE_TTL_MS });
    while (this.books.size > BOOK_CACHE_MAX) {
      const oldest = this.books.keys().next().value;
      if (oldest === undefined) break;
      this.books.delete(oldest);
    }
    return book;
  }
}

/** BookOrbit may send several authors in one string; AudiobookDB's filter takes one name. */
export function primaryAuthor(author: string | null): string | null {
  const first = author?.split(/[,;&]| and /i)[0]?.trim();
  return first ? first : null;
}

function definedFields<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined && field !== null)) as Partial<T>;
}
