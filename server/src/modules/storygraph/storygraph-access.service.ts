import { Injectable, Logger } from '@nestjs/common';
import type { StorygraphRefusal, StorygraphRefusalReason } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { StorygraphRetryRepository } from './storygraph-retry.repository';

const ACCESS_EVENT = 'storygraph.access';
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
/** The wait before each try while StoryGraph keeps refusing. The last one repeats. */
const TRY_GAPS_MS = [15 * MINUTE_MS, HOUR_MS, 3 * HOUR_MS, 6 * HOUR_MS];
/** Refused again this soon after an answer, the waits carry on growing instead of starting over. */
const RELAPSE_MS = 6 * HOUR_MS;
const ANSWERED_WRITE_GAP_MS = 10 * MINUTE_MS;

type RequestRefusal = Exclude<StorygraphRefusalReason, 'signed_out'>;

/** How a response turned the request away, or null when StoryGraph itself answered, even with "no such book". */
export function storygraphRefusalReason(status: number, html: string, mitigated: string | null): RequestRefusal | null {
  if (status < 500 && status !== 403 && status !== 429) return null;
  if (mitigated === 'challenge' || /just a moment|challenge-platform|cf-chl/i.test(html)) return 'bot_check';
  if (status === 429) return 'rate_limited';
  return status === 403 ? 'refused' : 'down';
}

/**
 * Fork: remembers whether StoryGraph is answering each person's sign-in, since when it is not, and
 * when to try next. The StoryGraph client reports every request here, so a failure to keep the
 * record is logged and never reaches the request.
 */
@Injectable()
export class StorygraphAccessService {
  private readonly logger = new Logger(StorygraphAccessService.name);
  private readonly answeredWrittenAt = new Map<number, number>();

  constructor(private readonly repository: StorygraphRetryRepository) {}

  async noteAnswered(userId: number): Promise<void> {
    const now = Date.now();
    if (now - (this.answeredWrittenAt.get(userId) ?? 0) < ANSWERED_WRITE_GAP_MS) return;
    await this.keep(userId, async () => {
      const found = await this.repository.findAccess(userId);
      if (!found) return;
      const previous = found.access;
      await this.repository.saveAccess(userId, {
        refusalReason: null,
        refusalStatus: null,
        refusedSince: null,
        lastAnsweredAt: new Date(now),
        // Whatever waited for an answer can go ahead now.
        nextTryAt: previous?.refusalReason ? new Date(now) : (previous?.nextTryAt ?? null),
      });
      this.answeredWrittenAt.set(userId, now);
      if (previous?.refusalReason) {
        this.logger.log(
          `[${ACCESS_EVENT}] [end] userId=${userId} durationMs=${now - (previous.refusedSince?.getTime() ?? now)} reason=${previous.refusalReason} - StoryGraph answers again`,
        );
      }
    });
  }

  async noteRefused(userId: number, reason: RequestRefusal, status: number | null): Promise<void> {
    this.answeredWrittenAt.delete(userId);
    await this.keep(userId, async () => {
      const found = await this.repository.findAccess(userId);
      if (!found) return;
      const now = new Date();
      const previous = found.access;
      const ongoing = Boolean(previous?.refusalReason && previous.refusalReason !== 'signed_out');
      const relapsed = !ongoing && previous?.lastRefusedAt && now.getTime() - previous.lastRefusedAt.getTime() < RELAPSE_MS;
      const tries = ongoing ? previous!.tries : relapsed ? previous!.tries + 1 : 0;
      await this.repository.saveAccess(userId, {
        refusalReason: reason,
        refusalStatus: status,
        refusedSince: (ongoing ? previous?.refusedSince : null) ?? now,
        lastRefusedAt: now,
        tries,
        nextTryAt: (ongoing ? previous?.nextTryAt : null) ?? nextTry(now, tries),
      });
      if (!ongoing) {
        this.logger.warn(
          `[${ACCESS_EVENT}] [fail] userId=${userId} durationMs=0 status=${status ?? 'none'} errorClass=StorygraphRefusal error="${reason}" - StoryGraph turns requests away`,
        );
      }
    });
  }

  /** The saved sign-in no longer works. Nothing is tried until fresh cookies are saved. */
  async noteSignedOut(userId: number): Promise<void> {
    this.answeredWrittenAt.delete(userId);
    await this.keep(userId, async () => {
      const found = await this.repository.findAccess(userId);
      if (!found) return;
      const now = new Date();
      await this.repository.saveAccess(userId, {
        refusalReason: 'signed_out',
        refusalStatus: null,
        refusedSince: (found.access?.refusalReason === 'signed_out' ? found.access.refusedSince : null) ?? now,
        lastRefusedAt: now,
        nextTryAt: null,
      });
    });
  }

  async noteCookiesSaved(userId: number): Promise<void> {
    await this.keep(userId, async () => {
      const previous = (await this.repository.findAccess(userId))?.access;
      if (!previous?.refusalReason) return;
      const cleared = previous.refusalReason === 'signed_out' ? { refusalReason: null, refusedSince: null } : {};
      await this.repository.saveAccess(userId, { ...cleared, tries: 0, nextTryAt: new Date() });
    });
  }

  /** A try on the schedule got no answer: wait longer before the next one. */
  async tryFailed(userId: number): Promise<void> {
    const tries = ((await this.repository.findAccess(userId))?.access?.tries ?? 0) + 1;
    await this.repository.saveAccess(userId, { tries, nextTryAt: nextTry(new Date(), tries) });
  }

  async settle(userId: number): Promise<void> {
    await this.repository.saveAccess(userId, { nextTryAt: null });
  }

  async isRefused(userId: number): Promise<boolean> {
    return Boolean((await this.repository.findAccess(userId))?.access?.refusalReason);
  }

  async refusal(userId: number): Promise<StorygraphRefusal | null> {
    const row = (await this.repository.findAccess(userId))?.access;
    if (!row?.refusalReason || !row.refusedSince) return null;
    return {
      reason: row.refusalReason,
      status: row.refusalStatus,
      since: row.refusedSince.toISOString(),
      lastTriedAt: (row.lastRefusedAt ?? row.refusedSince).toISOString(),
      lastAnsweredAt: row.lastAnsweredAt?.toISOString() ?? null,
      nextTryAt: row.nextTryAt?.toISOString() ?? null,
    };
  }

  private async keep(userId: number, write: () => Promise<void>): Promise<void> {
    const startedAt = Date.now();
    try {
      await write();
    } catch (error) {
      this.logger.warn(
        `[${ACCESS_EVENT}] [fail] userId=${userId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - StoryGraph access not recorded`,
      );
    }
  }
}

function nextTry(now: Date, tries: number): Date {
  return new Date(now.getTime() + TRY_GAPS_MS[Math.min(tries, TRY_GAPS_MS.length - 1)]!);
}
