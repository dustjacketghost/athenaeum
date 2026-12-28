import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { ReadStatus, SeriesDropResult, SeriesDropUndoResult } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { SeriesDropRow } from '../../db/schema';
import {
  ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED,
  AchievementEventsService,
  type BookStatusChangedPayload,
} from '../achievement/achievement-events.service';
import { BookService } from '../book/book.service';
import { LibraryService } from '../library/library.service';
import { NewReleasesService } from '../new-releases/new-releases.service';
import { UserBookStatusService } from '../user-book-status/user-book-status.service';
import { SeriesDropRepository, type DropCandidate, type DropVisibility } from './series-drop.repository';

const BATCH = 500;
/** How soon a book added to a dropped series is marked. */
const SWEEP_INTERVAL_MS = 60_000;

/**
 * Fork. Abandoning a book gives up on the rest of its series: the later books turn Not Interested,
 * also ones added afterwards, and New Releases stops following it. Leaving Abandoned undoes it.
 * The website and the app ask for this themselves, so an import or a device sync never does it.
 */
@Injectable()
export class SeriesDropService implements OnModuleInit {
  private readonly logger = new Logger(SeriesDropService.name);
  private sweeping = false;

  constructor(
    private readonly repository: SeriesDropRepository,
    private readonly bookService: BookService,
    private readonly libraryService: LibraryService,
    private readonly statuses: UserBookStatusService,
    private readonly newReleases: NewReleasesService,
    private readonly events: AchievementEventsService,
  ) {}

  onModuleInit(): void {
    this.events.on(ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED, (payload: BookStatusChangedPayload) => {
      if (payload.previousStatus === 'abandoned' && payload.newStatus !== 'abandoned') void this.undoAfterReturn(payload.userId, payload.bookId);
    });
  }

  async drop(bookId: number, user: RequestUser): Promise<SeriesDropResult> {
    await this.bookService.verifyBookAccess(bookId, user);
    const nothing: SeriesDropResult = { seriesName: null, markedBookIds: [], unfollowed: false };
    const target = await this.repository.findTarget(user.id, bookId);
    if (!target) return nothing;
    const drop = await this.repository.create(user.id, bookId, target.seriesId);
    if (!drop) return nothing;

    const event = 'series.drop';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] userId=${user.id} bookId=${bookId} seriesId=${target.seriesId} - dropping the rest of a series`);
    try {
      const { follow, wasUnfollowed } = await this.newReleases.dropSeries(user.id, target.seriesName, target.seriesId);
      await this.repository.saveFollow(drop.id, follow, wasUnfollowed);
      const markedBookIds = await this.markAll({
        dropId: drop.id,
        visible: {
          libraryIds: await this.libraryService.findAccessibleLibraryIds(user),
          contentFilters: user.isSuperuser ? undefined : user.contentFilters,
        },
      });
      this.logger.log(
        `[${event}] [end] userId=${user.id} bookId=${bookId} seriesId=${target.seriesId} durationMs=${Date.now() - startedAt} marked=${markedBookIds.length} unfollowed=${follow !== null} - dropped the rest of a series`,
      );
      return { seriesName: target.seriesName, markedBookIds, unfollowed: follow !== null };
    } catch (error) {
      this.logFailure(event, `userId=${user.id} bookId=${bookId} seriesId=${target.seriesId}`, startedAt, error);
      throw error;
    }
  }

  async undo(bookId: number, user: RequestUser): Promise<SeriesDropUndoResult> {
    await this.bookService.verifyBookAccess(bookId, user);
    return { restored: await this.restore(user.id, bookId) };
  }

  /** Marks books that joined a dropped series since the last look. */
  @Interval(SWEEP_INTERVAL_MS)
  async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    const startedAt = Date.now();
    try {
      const marked = await this.markAll();
      if (marked.length > 0) {
        this.logger.log(
          `[series.drop_sweep] [end] durationMs=${Date.now() - startedAt} marked=${marked.length} - marked new books of dropped series`,
        );
      }
    } catch (error) {
      this.logFailure('series.drop_sweep', '', startedAt, error);
    } finally {
      this.sweeping = false;
    }
  }

  private async markAll(scope?: { dropId: number; visible: DropVisibility }): Promise<number[]> {
    const marked: number[] = [];
    for (;;) {
      const candidates = await this.repository.findCandidates(BATCH, scope);
      const claimed = await this.repository.claim(candidates);
      const byUser = new Map<number, DropCandidate[]>();
      for (const row of claimed) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
      for (const [userId, rows] of byUser) {
        const ids = [...new Set(rows.map((row) => row.bookId))];
        await this.statuses.bulkSetManual(userId, ids, 'not_interested');
        marked.push(...ids);
      }
      if (candidates.length < BATCH || claimed.length === 0) return marked;
    }
  }

  private async undoAfterReturn(userId: number, bookId: number): Promise<void> {
    const startedAt = Date.now();
    try {
      await this.restore(userId, bookId);
    } catch (error) {
      this.logFailure('series.drop_undo', `userId=${userId} bookId=${bookId}`, startedAt, error);
    }
  }

  private async restore(userId: number, bookId: number): Promise<SeriesDropUndoResult['restored']> {
    const drop = await this.repository.find(userId, bookId);
    if (!drop) return [];
    const startedAt = Date.now();
    const marked = await this.repository.findMarked(drop);
    if (!(await this.repository.remove(drop.id))) return [];
    const byStatus = new Map<ReadStatus, number[]>();
    for (const row of marked) byStatus.set(row.previousStatus, [...(byStatus.get(row.previousStatus) ?? []), row.bookId]);
    for (const [status, ids] of byStatus) await this.statuses.bulkSetManual(userId, ids, status);
    await this.restoreFollow(drop);
    this.logger.log(
      `[series.drop_undo] [end] userId=${userId} bookId=${bookId} seriesId=${drop.seriesId} durationMs=${Date.now() - startedAt} restored=${marked.length} refollowed=${drop.follow !== null} - picked a series back up`,
    );
    return marked.map((row) => ({ bookId: row.bookId, status: row.previousStatus }));
  }

  private async restoreFollow(drop: SeriesDropRow): Promise<void> {
    const name = drop.follow?.name ?? (await this.repository.findSeriesName(drop.seriesId));
    if (name) await this.newReleases.undropSeries(drop.userId, name, drop.seriesId, drop.follow, drop.wasUnfollowed);
  }

  private logFailure(event: string, ids: string, startedAt: number, error: unknown): void {
    const err = error instanceof Error ? error : new Error(String(error));
    this.logger.warn(
      `[${event}] [fail] ${ids ? `${ids} ` : ''}durationMs=${Date.now() - startedAt} errorClass=${err.constructor.name} error="${sanitizeLogValue(err.message)}" - series drop failed`,
    );
  }
}
