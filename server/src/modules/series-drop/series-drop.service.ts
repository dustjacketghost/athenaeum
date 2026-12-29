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
import { AppSettingsService } from '../app-settings/app-settings.service';
import { BookService } from '../book/book.service';
import { LibraryService } from '../library/library.service';
import { NewReleasesService } from '../new-releases/new-releases.service';
import { UserBookStatusService } from '../user-book-status/user-book-status.service';
import { SeriesDropRepository, type DropCandidate, type DropTarget, type DropVisibility } from './series-drop.repository';

/** Small, so a status the reader picks meanwhile is seen before the next books are written. */
const BATCH = 50;
/** How soon a book added to a dropped series is marked. */
const SWEEP_INTERVAL_MS = 60_000;
const PAST_DONE_KEY = 'series_drop_past_done';

/**
 * Fork. Abandoning a book gives up on the rest of its series: the later books turn Not Interested,
 * also ones added afterwards, and New Releases stops following it. Leaving Abandoned undoes it.
 * The website and the app ask for this themselves, so an import or a device sync never does it.
 */
@Injectable()
export class SeriesDropService implements OnModuleInit {
  private readonly logger = new Logger(SeriesDropService.name);
  private sweeping = false;
  private pastDone = false;
  private readonly restoring = new Map<string, Promise<SeriesDropUndoResult['restored']>>();
  private readonly turns = new Map<number, Promise<unknown>>();

  constructor(
    private readonly repository: SeriesDropRepository,
    private readonly bookService: BookService,
    private readonly libraryService: LibraryService,
    private readonly statuses: UserBookStatusService,
    private readonly newReleases: NewReleasesService,
    private readonly events: AchievementEventsService,
    private readonly appSettings: AppSettingsService,
  ) {}

  onModuleInit(): void {
    this.events.on(ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED, (payload: BookStatusChangedPayload) => {
      if (payload.previousStatus === 'abandoned' && payload.newStatus !== 'abandoned') void this.undoAfterReturn(payload.userId, payload.bookId);
    });
  }

  async drop(bookId: number, user: RequestUser): Promise<SeriesDropResult> {
    await this.bookService.verifyBookAccess(bookId, user);
    return this.inTurn(user.id, () => this.dropOnce(bookId, user));
  }

  private async dropOnce(bookId: number, user: RequestUser): Promise<SeriesDropResult> {
    const nothing: SeriesDropResult = { seriesName: null, markedBookIds: [], unfollowed: false };
    const target = await this.repository.findTarget(user.id, bookId);
    if (!target) return nothing;

    const event = 'series.drop';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] userId=${user.id} bookId=${bookId} seriesId=${target.seriesId} - dropping the rest of a series`);
    try {
      const drop = await this.start(user.id, bookId, target);
      if (!drop) return nothing;
      // The book may have left Abandoned before there was a drop to undo.
      if (!(await this.repository.findTarget(user.id, bookId))) {
        await this.restoreOnce(user.id, bookId);
        return nothing;
      }
      const { follow } = drop;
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

  /** Marks books that joined a dropped series since the last look, and undoes drops whose book left Abandoned unnoticed. */
  @Interval(SWEEP_INTERVAL_MS)
  async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    const startedAt = Date.now();
    try {
      if (!this.pastDone) await this.dropPast();
      for (const { userId, bookId } of await this.repository.findLeft(BATCH)) await this.undoAfterReturn(userId, bookId);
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

  /** Once ever: gives up on the series administrators abandoned before this existed. The sweep then marks their later books. */
  private async dropPast(): Promise<void> {
    const event = 'series.drop_past';
    const startedAt = Date.now();
    try {
      if ((await this.appSettings.getValues([PAST_DONE_KEY])).get(PAST_DONE_KEY) !== 'true') {
        this.logger.log(`[${event}] [start] - dropping the rest of series abandoned earlier`);
        let dropped = 0;
        for (;;) {
          const past = await this.repository.findPast(BATCH);
          for (const { userId, bookId, ...target } of past) {
            await this.inTurn(userId, () => this.start(userId, bookId, target));
            dropped++;
          }
          if (past.length < BATCH) break;
        }
        await this.appSettings.setValue(PAST_DONE_KEY, 'true');
        this.logger.log(`[${event}] [end] durationMs=${Date.now() - startedAt} dropped=${dropped} - dropped the rest of series abandoned earlier`);
      }
      this.pastDone = true;
    } catch (error) {
      this.logFailure(event, '', startedAt, error);
    }
  }

  /** Null when the book already has a drop. One that cannot be set up is taken back whole, so it can be tried again. */
  private async start(userId: number, bookId: number, { seriesId, seriesName }: DropTarget): Promise<SeriesDropRow | null> {
    const drop = await this.repository.create(userId, bookId, seriesId);
    if (!drop) return null;
    let taken: Pick<SeriesDropRow, 'follow' | 'wasUnfollowed'> | null = null;
    try {
      taken = await this.newReleases.dropSeries(userId, seriesName, seriesId);
      await this.repository.saveFollow(drop.id, taken.follow, taken.wasUnfollowed);
      return { ...drop, ...taken };
    } catch (error) {
      if (taken) await this.restoreFollow({ ...drop, ...taken });
      await this.repository.remove(drop.id);
      throw error;
    }
  }

  private async markAll(scope?: { dropId: number; visible: DropVisibility }): Promise<number[]> {
    const marked: number[] = [];
    for (;;) {
      const candidates = await this.repository.findCandidates(BATCH, scope);
      const claimed = await this.repository.claim(candidates);
      const byUser = new Map<number, DropCandidate[]>();
      for (const row of claimed) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
      const failures: unknown[] = [];
      for (const [userId, rows] of byUser) {
        const ids = [...new Set(rows.map((row) => row.bookId))];
        try {
          await this.statuses.bulkSetManual(userId, ids, 'not_interested');
          marked.push(...ids);
        } catch (error) {
          failures.push(error);
          await this.repository.release(userId, rows);
        }
      }
      if (failures.length > 0) throw failures[0];
      if (candidates.length < BATCH || claimed.length === 0) return marked;
    }
  }

  /** One drop or undo per reader at a time: an undo waits for the books a drop is still marking, and two undos never both pass the follow on. */
  private inTurn<T>(userId: number, work: () => Promise<T>): Promise<T> {
    const before = this.turns.get(userId) ?? Promise.resolve();
    const result = before.then(work);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    this.turns.set(userId, settled);
    void settled.then(() => {
      if (this.turns.get(userId) === settled) this.turns.delete(userId);
    });
    return result;
  }

  private async undoAfterReturn(userId: number, bookId: number): Promise<void> {
    const startedAt = Date.now();
    try {
      await this.restore(userId, bookId);
    } catch (error) {
      this.logFailure('series.drop_undo', `userId=${userId} bookId=${bookId}`, startedAt, error);
    }
  }

  /** An undo asked for while one runs shares its outcome. */
  private restore(userId: number, bookId: number): Promise<SeriesDropUndoResult['restored']> {
    const key = `${userId}:${bookId}`;
    const running = this.restoring.get(key);
    if (running) return running;
    const started = this.inTurn(userId, () => this.restoreOnce(userId, bookId)).finally(() => this.restoring.delete(key));
    this.restoring.set(key, started);
    return started;
  }

  /** The drop goes last, so an undo that fails halfway can be asked for again. */
  private async restoreOnce(userId: number, bookId: number): Promise<SeriesDropUndoResult['restored']> {
    const drop = await this.repository.find(userId, bookId);
    if (!drop) return [];
    const startedAt = Date.now();
    const restored: SeriesDropUndoResult['restored'] = [];
    for (let after = 0; ;) {
      const marked = await this.repository.findMarked(drop, after, BATCH);
      const byStatus = new Map<ReadStatus, number[]>();
      for (const row of marked) byStatus.set(row.previousStatus, [...(byStatus.get(row.previousStatus) ?? []), row.bookId]);
      for (const [status, ids] of byStatus) await this.statuses.bulkSetManual(userId, ids, status);
      restored.push(...marked.map((row) => ({ bookId: row.bookId, status: row.previousStatus })));
      if (marked.length < BATCH) break;
      after = marked[marked.length - 1].bookId;
    }
    if (!(await this.repository.handOverFollow(drop))) await this.restoreFollow(drop);
    await this.repository.remove(drop.id);
    this.logger.log(
      `[series.drop_undo] [end] userId=${userId} bookId=${bookId} seriesId=${drop.seriesId} durationMs=${Date.now() - startedAt} restored=${restored.length} refollowed=${drop.follow !== null} - picked a series back up`,
    );
    return restored;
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
