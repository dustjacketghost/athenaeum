import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import * as cheerio from 'cheerio';
import type {
  StorygraphBookRating,
  StorygraphRatingOutcome,
  StorygraphRatingsRun,
  StorygraphRatingsStatus,
  StorygraphRatingsStopReason,
} from '@bookorbit/types';
import { STORYGRAPH_RATING_PROVIDER } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import { LibraryService } from '../library/library.service';
import { UserService } from '../user/user.service';
import { StorygraphAccessService } from './storygraph-access.service';
import { StorygraphBookMatchService, type StorygraphSearchFailure } from './storygraph-book-match.service';
import { StorygraphClientService, type StorygraphCookies } from './storygraph-client.service';
import { StorygraphPendingLinksService } from './storygraph-pending-links.service';
import { StorygraphRatingsRepository } from './storygraph-ratings.repository';
import { type BookSyncData, type StorygraphBookAccessScope, StorygraphRepository } from './storygraph.repository';

const PASS_EVENT = 'storygraph.ratings_pass';
const BOOK_EVENT = 'storygraph.rating_book';
const BATCH_SIZE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long each kind of answer is trusted before a pass looks at the book again. */
const RECHECK_AFTER_MS: Record<StorygraphRatingOutcome, number> = {
  rated: 30 * DAY_MS,
  unrated: 30 * DAY_MS,
  no_match: 90 * DAY_MS,
  failed: DAY_MS,
};
/** After this many books in a row that StoryGraph would not answer for, the pass gives up until the next one. */
const FAILURES_BEFORE_STOP = 5;

const FAILURE_MESSAGES: Record<StorygraphSearchFailure, string> = {
  session_expired: 'StoryGraph signed you out. Paste fresh cookies in Settings.',
  unavailable: 'StoryGraph is turning requests away right now. Try again later.',
};

/** The average shown on a StoryGraph book's community reviews page, or null when it has none yet. */
export function parseStorygraphAverageRating(html: string): number | null {
  const text = cheerio.load(html)('.average-star-rating').first().text().trim();
  const value = Number.parseFloat(text);
  return Number.isFinite(value) && value > 0 && value <= 5 ? Math.round(value * 100) / 100 : null;
}

type BookCheck = { outcome: StorygraphRatingOutcome; storygraphBookId: string | null; rating: number | null } | { stop: StorygraphRatingsStopReason };

interface ActiveRun extends StorygraphRatingsRun {
  cancelRequested: boolean;
}

class StopPass extends Error {
  constructor(readonly reason: StorygraphRatingsStopReason) {
    super(reason);
  }
}

/**
 * Fork: reads each book's average rating on StoryGraph through the sign-in StoryGraph sync uses, and
 * saves it beside the other sites' ratings. It only ever reads from StoryGraph, so it works with sync
 * switched off. A pass walks the person's books slowly (the StoryGraph client spaces every request),
 * skips books looked at recently, and stops when the sign-in runs out or StoryGraph turns it away.
 * Nothing needs saving to carry on after a restart: the next pass skips what was already done.
 */
@Injectable()
export class StorygraphRatingsService {
  private readonly logger = new Logger(StorygraphRatingsService.name);
  private readonly runs = new Map<number, ActiveRun>();
  private readonly running = new Set<number>();
  private readonly loops = new Map<number, Promise<void>>();

  constructor(
    private readonly repository: StorygraphRatingsRepository,
    private readonly storygraph: StorygraphRepository,
    private readonly client: StorygraphClientService,
    private readonly matcher: StorygraphBookMatchService,
    private readonly bookService: BookService,
    private readonly libraryService: LibraryService,
    private readonly users: UserService,
    private readonly access: StorygraphAccessService,
    private readonly pendingLinks: StorygraphPendingLinksService,
  ) {}

  async status(userId: number): Promise<StorygraphRatingsStatus> {
    const [enabled, cookies, ratedBooks, refusal, waitingLinks] = await Promise.all([
      this.repository.isEnabled(userId),
      this.cookiesFor(userId),
      this.repository.countRated(userId, STORYGRAPH_RATING_PROVIDER),
      this.access.refusal(userId),
      this.pendingLinks.countWaiting(userId),
    ]);
    const run = this.runs.get(userId);
    return {
      enabled,
      connected: cookies !== null,
      running: this.running.has(userId),
      run: run ? toPublicRun(run) : null,
      ratedBooks,
      refusal: cookies ? refusal : null,
      waitingLinks,
    };
  }

  async setEnabled(userId: number, enabled: boolean): Promise<StorygraphRatingsStatus> {
    await this.repository.setEnabled(userId, enabled);
    if (!enabled) this.requestCancel(userId);
    return this.status(userId);
  }

  async start(user: RequestUser, trigger: StorygraphRatingsRun['trigger'] = 'manual'): Promise<StorygraphRatingsStatus> {
    if (!this.running.has(user.id)) {
      const cookies = await this.cookiesFor(user.id);
      if (!cookies) throw new BadRequestException('Connect StoryGraph first');
      if (!(await this.repository.isEnabled(user.id))) throw new BadRequestException('StoryGraph ratings are switched off');
      this.begin(user, cookies, trigger);
    }
    return this.status(user.id);
  }

  async cancel(userId: number): Promise<StorygraphRatingsStatus> {
    this.requestCancel(userId);
    return this.status(userId);
  }

  private requestCancel(userId: number): void {
    const run = this.runs.get(userId);
    if (run && this.running.has(userId)) run.cancelRequested = true;
  }

  /** Checked hourly: each connected person gets a pass a day, which looks only at books that are due. */
  @Cron('0 41 * * * *')
  async runScheduled(now: Date = new Date()): Promise<void> {
    const userIds = await this.repository.findUserIdsToRun();
    for (const userId of userIds) {
      const last = this.runs.get(userId);
      if (this.running.has(userId) || (last && now.getTime() - Date.parse(last.startedAt) < DAY_MS)) continue;
      const user = await this.users.findByIdWithPermissions(userId);
      if (!user?.active) continue;
      const cookies = await this.cookiesFor(userId);
      if (cookies && (await this.repository.isEnabled(userId))) this.begin(user, cookies, 'scheduled');
    }
  }

  /** Resolves once the person's pass, if any, has ended. For tests. */
  async whenIdle(userId: number): Promise<void> {
    await this.loops.get(userId);
  }

  async bookRating(userId: number, bookId: number): Promise<StorygraphBookRating> {
    const [available, check, state, rating, pendingLink] = await Promise.all([
      this.isAvailable(userId),
      this.repository.findCheck(bookId),
      this.storygraph.findBookState(userId, bookId),
      this.repository.findRating(bookId, STORYGRAPH_RATING_PROVIDER),
      this.pendingLinks.forBook(userId, bookId),
    ]);
    return {
      bookId,
      available,
      storygraphBookId: check?.storygraphBookId ?? state?.storygraphBookId ?? null,
      rating,
      outcome: check?.outcome ?? null,
      checkedAt: check?.checkedAt.toISOString() ?? null,
      pendingLink,
    };
  }

  /** Looks the book up again now, whenever it was last looked at. */
  async refreshBook(user: RequestUser, bookId: number): Promise<StorygraphBookRating> {
    const { cookies, book } = await this.prepareBook(user, bookId);
    await this.checkAndSave(user.id, cookies, book, true);
    return this.bookRating(user.id, bookId);
  }

  /** Reads the rating of the book a waiting link now points at. Left to the next pass when that fails. */
  async readAfterLink(user: RequestUser, bookId: number): Promise<void> {
    try {
      await this.refreshBook(user, bookId);
    } catch {
      await this.repository.expireCheck(bookId);
    }
  }

  wasBlocked(userId: number): boolean {
    return this.runs.get(userId)?.stoppedReason === 'blocked';
  }

  /** Starts the pass StoryGraph cut short again, now that it answers. */
  async resumeIfBlocked(user: RequestUser): Promise<void> {
    if (!this.wasBlocked(user.id)) return;
    const cookies = await this.cookiesFor(user.id);
    if (cookies && (await this.repository.isEnabled(user.id))) this.begin(user, cookies, 'scheduled');
  }

  /**
   * Points the book at the StoryGraph book the person pasted, then reads that book's rating. When
   * StoryGraph gives no answer the link is kept to try again, and the book stays as it was.
   */
  async linkBook(user: RequestUser, bookId: number, input: string): Promise<StorygraphBookRating> {
    const { cookies, book } = await this.prepareBook(user, bookId);
    let failure: StorygraphSearchFailure | undefined;
    const resolved = await this.matcher.resolveManualInput(user.id, cookies, input, (reason) => (failure = reason));
    if (!resolved) {
      if (!failure) throw new BadRequestException('That StoryGraph book could not be found');
      if (await this.pendingLinks.save(user.id, bookId, input, failure)) return this.bookRating(user.id, bookId);
      throw new BadRequestException(FAILURE_MESSAGES[failure]);
    }
    const previous = await this.storygraph.findBookState(user.id, bookId);
    await this.storygraph.upsertBookState({
      userId: user.id,
      bookId,
      storygraphBookId: resolved.storygraphBookId,
      matchMethod: 'manual',
      matchError: null,
      lastSyncedAt: null,
    });
    await this.pendingLinks.discard(user.id, bookId);
    if (previous?.storygraphBookId !== resolved.storygraphBookId) await this.bookService.saveStorygraphRating(bookId, null);
    await this.checkAndSave(user.id, cookies, book, true);
    return this.bookRating(user.id, bookId);
  }

  private async prepareBook(user: RequestUser, bookId: number): Promise<{ cookies: StorygraphCookies; book: BookSyncData }> {
    const cookies = await this.cookiesFor(user.id);
    if (!cookies) throw new BadRequestException('Connect StoryGraph first');
    if (!(await this.repository.isEnabled(user.id))) throw new BadRequestException('StoryGraph ratings are switched off');
    const book = await this.storygraph.findBookSyncData(user.id, bookId, await this.accessScope(user));
    if (!book) throw new BadRequestException('Book not found');
    return { cookies, book };
  }

  private begin(user: RequestUser, cookies: StorygraphCookies, trigger: StorygraphRatingsRun['trigger']): void {
    if (this.running.has(user.id)) return;
    const run: ActiveRun = {
      trigger,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      cancelled: false,
      stoppedReason: null,
      processed: 0,
      rated: 0,
      unrated: 0,
      noMatch: 0,
      failed: 0,
      cancelRequested: false,
    };
    this.runs.set(user.id, run);
    this.running.add(user.id);
    const loop = this.runPass(user, cookies, run).catch((error: unknown) => {
      this.logger.error(
        `[${PASS_EVENT}] [fail] userId=${user.id} processed=${run.processed} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - the pass stopped`,
      );
    });
    this.loops.set(user.id, loop);
  }

  private async runPass(user: RequestUser, cookies: StorygraphCookies, run: ActiveRun): Promise<void> {
    const startedAt = Date.now();
    this.logger.log(`[${PASS_EVENT}] [start] userId=${user.id} trigger=${run.trigger} - reading StoryGraph ratings`);
    try {
      const probe = await this.probe(user.id, cookies);
      if (probe) throw new StopPass(probe);
      const scope = await this.accessScope(user);
      let failuresInARow = 0;
      let afterBookId: number | undefined;
      for (;;) {
        const books = await this.storygraph.findBookSyncDataBatch(user.id, scope, BATCH_SIZE, afterBookId);
        if (books.length === 0) break;
        afterBookId = books[books.length - 1]!.bookId;
        const checks = new Map((await this.repository.findChecks(books.map((book) => book.bookId))).map((check) => [check.bookId, check]));
        for (const book of books) {
          if (run.cancelRequested) return;
          const check = checks.get(book.bookId);
          if (check && Date.now() - check.checkedAt.getTime() < RECHECK_AFTER_MS[check.outcome]) continue;

          // Read again for every book: StoryGraph renews the session as it answers, and the person may
          // have disconnected or pasted a new sign-in since the pass began.
          const current = await this.cookiesFor(user.id);
          if (!current) {
            run.cancelRequested = true;
            return;
          }
          const outcome = await this.checkAndSave(user.id, current, book, false);
          run.processed += 1;
          if (outcome === 'rated') run.rated += 1;
          else if (outcome === 'unrated') run.unrated += 1;
          else if (outcome === 'no_match') run.noMatch += 1;
          else run.failed += 1;

          failuresInARow = outcome === 'failed' ? failuresInARow + 1 : 0;
          if (failuresInARow >= FAILURES_BEFORE_STOP) throw new StopPass('blocked');
        }
      }
    } catch (error) {
      if (!(error instanceof StopPass)) throw error;
      run.stoppedReason = error.reason;
      this.logger.warn(
        `[${PASS_EVENT}] [fail] userId=${user.id} durationMs=${Date.now() - startedAt} errorClass=StopPass error="${error.reason}" - StoryGraph would not let the pass carry on`,
      );
    } finally {
      run.cancelled = run.cancelRequested;
      run.finishedAt = new Date().toISOString();
      this.running.delete(user.id);
      this.logger.log(
        `[${PASS_EVENT}] [end] userId=${user.id} durationMs=${Date.now() - startedAt} processed=${run.processed} rated=${run.rated} unrated=${run.unrated} noMatch=${run.noMatch} failed=${run.failed} cancelled=${run.cancelled} stopped=${run.stoppedReason ?? 'no'} - StoryGraph ratings pass ended`,
      );
    }
  }

  /**
   * Checks one book and stores what was found. A miss, an empty page or an error leaves the saved
   * rating alone, unless the empty page is for another StoryGraph book than the rating came from. A stop reason is thrown for the pass to handle.
   */
  private async checkAndSave(userId: number, cookies: StorygraphCookies, book: BookSyncData, single: boolean): Promise<StorygraphRatingOutcome> {
    const startedAt = Date.now();
    const result = await this.check(userId, cookies, book);
    if ('stop' in result) {
      if (single) throw new BadRequestException(FAILURE_MESSAGES.session_expired);
      throw new StopPass(result.stop);
    }
    if (single && result.outcome === 'failed') {
      throw new BadRequestException(FAILURE_MESSAGES.unavailable);
    }
    try {
      if (result.rating !== null) {
        await this.bookService.saveStorygraphRating(book.bookId, result.rating);
      } else if (result.outcome === 'unrated') {
        // Linked to another StoryGraph book since the last look, so the saved rating belongs to the old
        // one. Cleared before the check is saved: the saved check is what tells the two apart.
        const previous = await this.repository.findCheck(book.bookId);
        if (previous?.storygraphBookId && previous.storygraphBookId !== result.storygraphBookId) {
          await this.bookService.saveStorygraphRating(book.bookId, null);
        }
      }
      await this.repository.saveCheck({ bookId: book.bookId, userId, storygraphBookId: result.storygraphBookId, outcome: result.outcome });
    } catch (error) {
      if (single) throw error;
      // Most likely the book was deleted while the pass was looking it up. The others still count.
      this.logger.warn(
        `[${BOOK_EVENT}] [fail] userId=${userId} bookId=${book.bookId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - StoryGraph rating not saved`,
      );
      return 'failed';
    }
    if (single) {
      this.logger.log(
        `[${BOOK_EVENT}] [end] userId=${userId} bookId=${book.bookId} durationMs=${Date.now() - startedAt} outcome=${result.outcome} rating=${result.rating ?? 'none'} - StoryGraph rating checked`,
      );
    }
    return result.outcome;
  }

  private async check(userId: number, cookies: StorygraphCookies, book: BookSyncData): Promise<BookCheck> {
    const startedAt = Date.now();
    try {
      const failures: StorygraphSearchFailure[] = [];
      const match = await this.matcher.matchBook(userId, cookies, book, (failure) => failures.push(failure));
      if (!match) {
        if (failures.includes('session_expired')) return { stop: 'session_expired' };
        return { outcome: failures.length > 0 ? 'failed' : 'no_match', storygraphBookId: null, rating: null };
      }
      const response = await this.client.get(userId, cookies, `/books/${encodeURIComponent(match.storygraphBookId)}/community_reviews`);
      if (response.redirectedToSignIn) return { stop: 'session_expired' };
      if (response.status === 404) return { outcome: 'no_match', storygraphBookId: match.storygraphBookId, rating: null };
      if (response.status !== 200) {
        this.logger.warn(
          `[${BOOK_EVENT}] [fail] userId=${userId} bookId=${book.bookId} durationMs=${Date.now() - startedAt} errorClass=HttpStatus error="status ${response.status}" - StoryGraph reviews page not served`,
        );
        return { outcome: 'failed', storygraphBookId: match.storygraphBookId, rating: null };
      }
      const rating = parseStorygraphAverageRating(response.html);
      return { outcome: rating === null ? 'unrated' : 'rated', storygraphBookId: match.storygraphBookId, rating };
    } catch (error) {
      this.logger.warn(
        `[${BOOK_EVENT}] [fail] userId=${userId} bookId=${book.bookId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - StoryGraph rating check failed`,
      );
      return { outcome: 'failed', storygraphBookId: null, rating: null };
    }
  }

  /** Null when StoryGraph serves a signed-in page, else why it did not. */
  async probe(userId: number, cookies: StorygraphCookies): Promise<StorygraphRatingsStopReason | null> {
    try {
      const response = await this.client.get(userId, cookies, '/journal');
      if (response.redirectedToSignIn) return 'session_expired';
      return response.status === 200 ? null : 'blocked';
    } catch {
      return 'blocked';
    }
  }

  /** The stored sign-in, whether or not sync is switched on, for a person allowed to use StoryGraph. */
  private async cookiesFor(userId: number): Promise<StorygraphCookies | null> {
    const [settings, allowed] = await Promise.all([this.storygraph.findSettings(userId), this.storygraph.userHasStorygraphSyncPermission(userId)]);
    if (!allowed || !settings?.sessionCookie || !settings.rememberToken) return null;
    return { sessionCookie: settings.sessionCookie, rememberToken: settings.rememberToken };
  }

  private async isAvailable(userId: number): Promise<boolean> {
    const [cookies, enabled] = await Promise.all([this.cookiesFor(userId), this.repository.isEnabled(userId)]);
    return cookies !== null && enabled;
  }

  private async accessScope(user: RequestUser): Promise<StorygraphBookAccessScope> {
    return {
      accessibleLibraryIds: await this.libraryService.findAccessibleLibraryIds(user),
      contentFilters: user.isSuperuser ? undefined : user.contentFilters,
    };
  }
}

function toPublicRun(run: ActiveRun): StorygraphRatingsRun {
  return {
    trigger: run.trigger,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    cancelled: run.cancelled,
    stoppedReason: run.stoppedReason,
    processed: run.processed,
    rated: run.rated,
    unrated: run.unrated,
    noMatch: run.noMatch,
    failed: run.failed,
  };
}
