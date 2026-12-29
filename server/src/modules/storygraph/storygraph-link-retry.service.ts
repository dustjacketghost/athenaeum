import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { RequestUser } from '../../common/types/request-user';
import type { StorygraphPendingLinkRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { UserService } from '../user/user.service';
import { StorygraphAccessService } from './storygraph-access.service';
import { StorygraphBookMatchService, type StorygraphSearchFailure } from './storygraph-book-match.service';
import { StorygraphRatingsService } from './storygraph-ratings.service';
import { StorygraphRetryRepository } from './storygraph-retry.repository';
import { StorygraphSettingsService } from './storygraph-settings.service';
import { StorygraphSyncService } from './storygraph-sync.service';

const RETRY_EVENT = 'storygraph.link_retry';
const USERS_PER_TICK = 100;
const LINKS_PER_TRY = 50;

type LinkResult = 'linked' | 'not_found' | 'dropped' | StorygraphSearchFailure;

/**
 * Fork: tries StoryGraph again for people it turned away, with growing waits between tries. The
 * first waiting link is the test: while StoryGraph refuses it the others are left for next time.
 * Once StoryGraph answers, waiting links go through and a ratings check it cut short starts again.
 */
@Injectable()
export class StorygraphLinkRetryService {
  private readonly logger = new Logger(StorygraphLinkRetryService.name);
  private ticking = false;

  constructor(
    private readonly repository: StorygraphRetryRepository,
    private readonly access: StorygraphAccessService,
    private readonly settings: StorygraphSettingsService,
    private readonly matcher: StorygraphBookMatchService,
    private readonly sync: StorygraphSyncService,
    private readonly ratings: StorygraphRatingsService,
    private readonly bookService: BookService,
    private readonly users: UserService,
  ) {}

  @Cron('30 */5 * * * *')
  async runDue(now: Date = new Date()): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      for (const userId of await this.repository.findUserIdsDue(now, USERS_PER_TICK)) {
        const startedAt = Date.now();
        try {
          await this.tryUser(userId);
        } catch (error) {
          this.logFailure(`userId=${userId}`, startedAt, error, 'StoryGraph retry failed');
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  private async tryUser(userId: number): Promise<void> {
    const user = await this.users.findByIdWithPermissions(userId);
    const cookies = await this.settings.getStoredCookies(userId);
    if (!user?.active || !cookies) return this.access.settle(userId);

    const links = await this.repository.findWaitingLinks(userId, LINKS_PER_TRY);
    if (links.length === 0) {
      const cutShort = this.ratings.wasBlocked(userId);
      if (!cutShort && !(await this.access.isRefused(userId))) return this.access.settle(userId);
      const stopped = await this.ratings.probe(userId, cookies);
      if (stopped) return stopped === 'blocked' ? this.access.tryFailed(userId) : this.access.noteSignedOut(userId);
    }

    const startedAt = Date.now();
    const totals = { linked: 0, not_found: 0, dropped: 0 };
    if (links.length > 0) this.logger.log(`[${RETRY_EVENT}] [start] userId=${userId} waiting=${links.length} - trying waiting StoryGraph links`);
    for (const link of links) {
      const result = await this.tryLink(user, link);
      if (result === 'unavailable' || result === 'session_expired') {
        if (result === 'unavailable') await this.access.tryFailed(userId);
        else await this.access.noteSignedOut(userId);
        this.logger.warn(
          `[${RETRY_EVENT}] [fail] userId=${userId} durationMs=${Date.now() - startedAt} linked=${totals.linked} errorClass=StorygraphRefusal error="${result}" - StoryGraph gave no answer, the rest wait`,
        );
        return;
      }
      totals[result] += 1;
    }
    if (links.length > 0) {
      this.logger.log(
        `[${RETRY_EVENT}] [end] userId=${userId} durationMs=${Date.now() - startedAt} linked=${totals.linked} notFound=${totals.not_found} dropped=${totals.dropped} - waiting StoryGraph links tried`,
      );
    }
    await this.access.settle(userId);
    await this.ratings.resumeIfBlocked(user);
  }

  private async tryLink(user: RequestUser, link: StorygraphPendingLinkRow): Promise<LinkResult> {
    // Read again for every link: StoryGraph renews the session as it answers.
    const cookies = await this.settings.getStoredCookies(user.id);
    if (!cookies) return 'dropped';
    const startedAt = Date.now();
    try {
      await this.bookService.verifyBookAccess(link.bookId, user);
    } catch {
      await this.repository.claimPendingLink(link);
      return 'dropped';
    }

    let failure: StorygraphSearchFailure | undefined;
    const resolved = await this.matcher.resolveManualInput(user.id, cookies, link.storygraphBookId, (reason) => (failure = reason));
    if (failure) {
      await this.repository.updatePendingLink(link, { lastTriedAt: new Date() });
      return failure;
    }
    if (!resolved) {
      await this.repository.updatePendingLink(link, { status: 'not_found', lastTriedAt: new Date() });
      return 'not_found';
    }
    if (!(await this.repository.claimPendingLink(link))) return 'dropped';
    try {
      await this.sync.applyManualLink(user.id, link.bookId, resolved.storygraphBookId);
      await this.ratings.readAfterLink(user, link.bookId);
    } catch (error) {
      this.logFailure(`userId=${user.id} bookId=${link.bookId}`, startedAt, error, 'StoryGraph link not finished');
      return 'dropped';
    }
    return 'linked';
  }

  private logFailure(ids: string, startedAt: number, error: unknown, message: string): void {
    this.logger.warn(
      `[${RETRY_EVENT}] [fail] ${ids} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - ${message}`,
    );
  }
}
