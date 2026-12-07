import { Injectable, Logger } from '@nestjs/common';
import type { StoryGuideHubLookup } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { BookService } from '../book/book.service';
import { StoryGuideHubLookupRepository } from './story-guide-hub-lookup.repository';
import {
  MAX_HUB_MATCHES,
  authorsFit,
  hubSearchQuery,
  hubSearchUrl,
  parseHubSearchPage,
  sameBook,
  toHubMatch,
  type HubLookupBook,
  type HubSearchBook,
} from './story-guide-hub-lookup.parse';

const REQUEST_TIMEOUT_MS = 8_000;
/** A search page is a few kilobytes; anything far larger is not one. */
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'BookOrbit (+https://bookorbit.app)';
/** The hub changes slowly: one look per book every few hours is plenty, and spares it repeat visits. */
const ANSWER_TTL_MS = 6 * 60 * 60 * 1000;
/** A hub that could not be reached is asked again soon. */
const FAILURE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED = 500;

class HubUnavailableError extends Error {}

/** The body as text, stopping as soon as it passes the size limit. */
async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PAGE_BYTES) {
      await reader.cancel();
      throw new HubUnavailableError('page too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

interface Cached {
  until: number;
  value: StoryGuideHubLookup;
}

/**
 * Fork. Looks on BookOrbit Guides for a guide someone already published, before this server pays to
 * build one. The hub's downloads need a human check, so this only finds the book's page there.
 */
@Injectable()
export class StoryGuideHubLookupService {
  private readonly logger = new Logger(StoryGuideHubLookupService.name);
  private readonly cache = new Map<string, Cached>();
  private readonly inFlight = new Map<string, Promise<StoryGuideHubLookup>>();

  constructor(
    private readonly repository: StoryGuideHubLookupRepository,
    private readonly books: BookService,
  ) {}

  async lookup(bookId: number, user: RequestUser): Promise<StoryGuideHubLookup> {
    await this.books.verifyBookAccess(bookId, user);
    const book = await this.repository.lookupBook(bookId);
    if (!book) return { state: 'none', matches: [], searchUrl: hubSearchUrl('') };

    const key = JSON.stringify([book.title, book.authors, book.isbns]);
    const cached = this.cache.get(key);
    if (cached && cached.until > Date.now()) return cached.value;
    const running = this.inFlight.get(key);
    if (running) return running;

    const work = this.ask(bookId, book).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, work);
    const value = await work;
    this.remember(key, value);
    return value;
  }

  private remember(key: string, value: StoryGuideHubLookup) {
    this.cache.delete(key);
    if (this.cache.size >= MAX_CACHED) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { until: Date.now() + (value.state === 'unavailable' ? FAILURE_TTL_MS : ANSWER_TTL_MS), value });
  }

  private async ask(bookId: number, book: HubLookupBook): Promise<StoryGuideHubLookup> {
    const startedAt = Date.now();
    const query = hubSearchQuery(book);
    const searchUrl = hubSearchUrl(query);
    this.logger.log(`[story_guide.hub_lookup] [start] bookId=${bookId} hasIsbn=${book.isbns.length > 0} - looking on BookOrbit Guides`);
    try {
      let found: HubSearchBook[] = [];
      // An ISBN names one edition, whose title can differ from this copy's, so only the author is checked.
      if (book.isbns[0]) found = (await this.search(book.isbns[0])).filter((entry) => authorsFit(book.authors, entry.authors));
      if (found.length === 0) found = (await this.search(query)).filter((entry) => sameBook(book, entry));
      const matches = found.slice(0, MAX_HUB_MATCHES).map(toHubMatch);
      this.logger.log(
        `[story_guide.hub_lookup] [end] bookId=${bookId} durationMs=${Date.now() - startedAt} matches=${matches.length} - BookOrbit Guides answered`,
      );
      return { state: matches.length > 0 ? 'found' : 'none', matches, searchUrl };
    } catch (err) {
      const errorClass = err instanceof Error ? err.constructor.name : 'UnknownError';
      const error = sanitizeLogValue(err instanceof Error ? err.message : String(err));
      this.logger.warn(
        `[story_guide.hub_lookup] [fail] bookId=${bookId} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${error}" - BookOrbit Guides could not be asked`,
      );
      return { state: 'unavailable', matches: [], searchUrl };
    }
  }

  private async search(query: string): Promise<HubSearchBook[]> {
    const response = await fetch(hubSearchUrl(query), {
      headers: { Accept: 'text/html', 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new HubUnavailableError(`status ${response.status}`);
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > MAX_PAGE_BYTES) throw new HubUnavailableError('page too large');
    const html = await readLimited(response);
    const books = parseHubSearchPage(html);
    if (!books) throw new HubUnavailableError('not a search page');
    return books;
  }
}
