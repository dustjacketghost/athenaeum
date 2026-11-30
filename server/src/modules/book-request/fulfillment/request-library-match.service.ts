import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { canonicalizeBookRequestIsbn } from '@bookorbit/types';
import type { BookRequestMediaKind, BookRequestStatus } from '@bookorbit/types';

import { LibraryScopeService } from '../../../common/library-scope/library-scope.service';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import type { BookRequestRow } from '../../../db/schema';
import { lowerTitleKey, normalizeIsbn, normalizeToken } from '../book-request-dedupe.service';
import { BookRequestGateway } from '../book-request.gateway';
import { BookRequestNotifier } from '../book-request-notifier.service';
import { BookRequestRepository, type OwnedMatchLookup, type OwnedTitleMatch } from '../book-request.repository';
import { BookRequestDownloadRepository } from './book-request-download.repository';
import { RequestCompanionService } from './request-companion.service';

/**
 * Requests that are waiting on a book with nothing of BookOrbit's own on the way. A request that is
 * grabbed, downloading, importing or held for review belongs to the download pipeline, which files
 * and closes it itself; closing it from here would race that pipeline.
 */
export const LIBRARY_MATCH_STATUSES: readonly BookRequestStatus[] = ['pending', 'approved', 'searching', 'failed'];

const PAGE_SIZE = 200;

export interface LibraryMatchIdentity {
  isbn13s: string[];
  lowerTitles: string[];
}

/** Every ISBN13 and exact title a request could be filed under in the library. */
export function libraryMatchIdentity(
  request: Pick<BookRequestRow, 'title' | 'subtitle' | 'isbn10' | 'isbn13' | 'metadataSources'>,
): LibraryMatchIdentity {
  const isbn13s = new Set<string>();
  const direct = normalizeIsbn(request.isbn13);
  if (direct?.length === 13) isbn13s.add(direct);
  const canonical = canonicalizeBookRequestIsbn(request.isbn10, request.isbn13);
  if (canonical) isbn13s.add(canonical);
  for (const source of request.metadataSources ?? []) {
    const fromSource = canonicalizeBookRequestIsbn(source.isbn10, source.isbn13);
    if (fromSource) isbn13s.add(fromSource);
  }

  const lowerTitles = new Set<string>();
  const title = lowerTitleKey(request.title);
  if (title) lowerTitles.add(title);
  const subtitle = request.subtitle?.trim();
  if (title && subtitle) lowerTitles.add(lowerTitleKey(`${request.title}: ${subtitle}`));

  return { isbn13s: [...isbn13s], lowerTitles: [...lowerTitles] };
}

/**
 * A title alone is not a book, so a title match also needs one of the request's authors (pen names
 * included) on the library copy. A request that names no author is only ever matched by ISBN.
 */
export function matchByTitleAndAuthor(matches: OwnedTitleMatch[] | undefined, authors: readonly string[]): number | null {
  if (!matches?.length) return null;
  const wanted = new Set(authors.map((name) => normalizeToken(name)).filter(Boolean));
  if (wanted.size === 0) return null;
  return matches.find((match) => match.authorNames.some((name) => wanted.has(normalizeToken(name))))?.bookId ?? null;
}

export function findLibraryMatch(request: BookRequestRow, identity: LibraryMatchIdentity, owned: OwnedMatchLookup): number | null {
  for (const isbn13 of identity.isbn13s) {
    const bookId = owned.byIsbn13.get(isbn13);
    if (bookId !== undefined) return bookId;
  }
  for (const title of identity.lowerTitles) {
    const bookId = matchByTitleAndAuthor(owned.byTitle.get(title), request.authors ?? []);
    if (bookId !== null) return bookId;
  }
  return null;
}

/**
 * Fork. Closes a request on its own once the book is in the library, however it got there: filed
 * from the Book Dock by hand, dropped into a library folder and picked up by a scan, or brought in
 * by another tool. Requests BookOrbit downloads itself were already closed by the pipeline; this
 * covers everything else.
 *
 * A request counts as found when a present book in one of the requester's libraries has the
 * requested format (an audiobook request needs audio files) and either shares an ISBN with the
 * request or has the same title and one of the same authors. The request is then closed exactly as
 * if it had been closed by hand against that book, and the people following it get the usual
 * "available" notification in BookOrbit.
 *
 * It runs once at startup, which also settles requests for books that were already in the library,
 * and then every five minutes. Each run reads open requests a page at a time and looks them up in
 * batches per requester and format, on the same indexed lookups the request form uses.
 */
@Injectable()
export class RequestLibraryMatchService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RequestLibraryMatchService.name);
  private busy = false;

  constructor(
    private readonly repo: BookRequestRepository,
    private readonly downloads: BookRequestDownloadRepository,
    private readonly libraryScope: LibraryScopeService,
    private readonly notifier: BookRequestNotifier,
    private readonly companions: RequestCompanionService,
    private readonly gateway: BookRequestGateway,
  ) {}

  onApplicationBootstrap(): void {
    void this.sweep();
  }

  @Cron('0 */5 * * * *')
  async runScheduled(): Promise<void> {
    await this.sweep();
  }

  /** Returns how many requests were closed. */
  async sweep(): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    const startedAt = Date.now();
    let checked = 0;
    let closed = 0;
    try {
      const scopes = new Map<number, Promise<number[] | null>>();
      let afterId = 0;
      for (;;) {
        const page = await this.repo.findOpenForLibraryMatch(LIBRARY_MATCH_STATUSES, PAGE_SIZE, afterId);
        if (page.length === 0) break;
        afterId = page[page.length - 1].id;
        checked += page.length;
        closed += await this.matchPage(page, scopes);
        if (page.length < PAGE_SIZE) break;
      }
      if (closed > 0) {
        this.logger.log(
          `[book_request.library_match] [end] checked=${checked} durationMs=${Date.now() - startedAt} closed=${closed} - requests found in the library were closed`,
        );
      }
      return closed;
    } catch (error: unknown) {
      this.logger.error(
        `[book_request.library_match] [fail] checked=${checked} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - library sweep failed`,
      );
      return closed;
    } finally {
      this.busy = false;
    }
  }

  private async matchPage(page: BookRequestRow[], scopes: Map<number, Promise<number[] | null>>): Promise<number> {
    const groups = new Map<string, { userId: number; mediaKind: BookRequestMediaKind; requests: BookRequestRow[] }>();
    for (const request of page) {
      const key = `${request.userId}:${request.mediaKind}`;
      const group = groups.get(key) ?? { userId: request.userId, mediaKind: request.mediaKind as BookRequestMediaKind, requests: [] };
      group.requests.push(request);
      groups.set(key, group);
    }

    let closed = 0;
    for (const group of groups.values()) {
      if (!scopes.has(group.userId)) scopes.set(group.userId, this.libraryScope.visibleIdsOrAllForUserId(group.userId));
      const libraryIds = await scopes.get(group.userId)!;
      if (libraryIds !== null && libraryIds.length === 0) continue;

      const identities = new Map(group.requests.map((request) => [request.id, libraryMatchIdentity(request)]));
      const isbn13s = new Set<string>();
      const titles = new Set<string>();
      for (const identity of identities.values()) {
        identity.isbn13s.forEach((value) => isbn13s.add(value));
        identity.lowerTitles.forEach((value) => titles.add(value));
      }
      if (isbn13s.size === 0 && titles.size === 0) continue;

      const owned = await this.repo.findOwnedMatches([...isbn13s], [...titles], libraryIds, group.mediaKind);
      for (const request of group.requests) {
        const bookId = findLibraryMatch(request, identities.get(request.id)!, owned);
        if (bookId !== null && (await this.close(request, bookId))) closed++;
      }
    }
    return closed;
  }

  private async close(request: BookRequestRow, bookId: number): Promise<boolean> {
    // Conditional on the status read a moment ago: a person or the pipeline may have moved it since.
    const settled = await this.repo.updateIf(request.id, LIBRARY_MATCH_STATUSES, {
      status: 'available',
      matchedBookId: bookId,
      targetBookId: null,
      statusReason: null,
    });
    if (!settled) return false;

    try {
      await this.downloads.failInFlightForRequest(request.id, 'The book was found in the library');
      this.logger.log(
        `[book_request.library_match] [end] requestId=${request.id} bookId=${bookId} mediaKind=${request.mediaKind} from=${request.status} - request closed: the book is in the library`,
      );
      await this.notifier.notifyBookAvailable(request.id, bookId, {
        title: 'Your requested book is available',
        message: `"${request.title}" is in your library`,
        meta: { requestId: request.id, bookId },
      });
      await this.companions.handOn(settled, bookId);
    } catch (error: unknown) {
      this.logger.warn(
        `[book_request.library_match] [fail] requestId=${request.id} bookId=${bookId} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - request closed, but a follow-up step failed`,
      );
    } finally {
      this.gateway.emitChanged();
    }
    return true;
  }
}
