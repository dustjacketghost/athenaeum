import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';

import { isMetadataScoreFieldScoring, type MetadataScoreRecalculationState, type MetadataScoreWeights } from '@bookorbit/types';
import { APP_SETTING_KEYS } from '../../common/constants/app-settings.constants';
import { BookChangesService } from '../../common/book-changes/book-changes.service';
import { SeriesExpectedCountService } from '../../common/services/series-expected-count.service';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { MetadataScoreRepository } from './metadata-score.repository';
import { METADATA_SCORE_RULES_VERSION, MetadataScoreScorer, type ScoreData } from './metadata-score.scorer';

const RECALCULATION_PAGE_SIZE = 200;
const RECALCULATION_WRITE_CONCURRENCY = 25;
const ON_DEMAND_WRITE_CONCURRENCY = 25;
const RECALCULATION_EVENT = 'metadata_score.recalculate_all';
const RECALCULATION_BOOK_EVENT = 'metadata_score.recalculate_book';
const RULES_CHECK_EVENT = 'metadata_score.rules_check';
const SERIES_RESCORE_EVENT = 'metadata_score.series_total_rescore';
const SERIES_RESCORE_PAGE_SIZE = 500;
/** Left alone for a while after start, so a recalculation never competes with the server coming up. */
const RULES_CHECK_DELAY_MS = 30_000;

export enum MetadataRecalculationTrigger {
  MANUAL = 'manual',
  WEIGHTS_UPDATE = 'weights_update',
  RULES_UPDATE = 'rules_update',
}

export type MetadataRecalculationState = MetadataScoreRecalculationState;

export type MetadataRecalculationStatus = {
  state: MetadataRecalculationState;
  trigger: MetadataRecalculationTrigger | null;
  startedAt: Date | null;
  endedAt: Date | null;
  processed: number;
  succeeded: number;
  failed: number;
  error: string | null;
};

@Injectable()
export class MetadataScoreService implements OnApplicationBootstrap, OnModuleDestroy, OnModuleInit {
  private readonly logger = new Logger(MetadataScoreService.name);
  private rulesCheckTimer: ReturnType<typeof setTimeout> | null = null;
  private stopListeningToSeriesTotals: (() => void) | null = null;
  private readonly pendingBookCalculations = new Map<number, Promise<void>>();
  private runningPromise: Promise<void> | null = null;
  private status: MetadataRecalculationStatus = this.makeInitialStatus();

  constructor(
    private readonly repo: MetadataScoreRepository,
    private readonly scorer: MetadataScoreScorer,
    private readonly appSettings: AppSettingsService,
    private readonly bookChanges: BookChangesService,
    @Optional() private readonly seriesExpectedCount?: SeriesExpectedCountService,
  ) {}

  onModuleInit(): void {
    this.stopListeningToSeriesTotals = this.seriesExpectedCount?.onTotalsAppearedOrCleared((seriesIds) => this.rescoreSeries(seriesIds)) ?? null;
  }

  onApplicationBootstrap(): void {
    this.rulesCheckTimer = setTimeout(() => {
      this.rulesCheckTimer = null;
      void this.recalculateIfRulesChanged();
    }, RULES_CHECK_DELAY_MS);
    this.rulesCheckTimer.unref();
  }

  onModuleDestroy(): void {
    this.stopListeningToSeriesTotals?.();
    this.stopListeningToSeriesTotals = null;
    if (this.rulesCheckTimer) clearTimeout(this.rulesCheckTimer);
    this.rulesCheckTimer = null;
  }

  /**
   * Fork. Stored scores only change when a book is scored again, so a release that changes the rules would leave every
   * score worked out the old way until someone pressed Recalculate all. The version is saved once a pass completes, so
   * an interrupted pass runs again on the next start.
   */
  async recalculateIfRulesChanged(): Promise<void> {
    const startedAt = Date.now();
    try {
      const stored = await this.appSettings.getValue(APP_SETTING_KEYS.METADATA_SCORE_RULES_VERSION);
      if (stored === String(METADATA_SCORE_RULES_VERSION)) return;
      this.logger.log(
        `[${RULES_CHECK_EVENT}] [start] storedVersion=${stored ?? 'none'} currentVersion=${METADATA_SCORE_RULES_VERSION} - score rules changed, recalculating every book`,
      );
      const { started } = this.requestRecalculation(MetadataRecalculationTrigger.RULES_UPDATE);
      await this.runningPromise;
      const completed = started && this.status.state === 'completed';
      if (completed) await this.appSettings.setValue(APP_SETTING_KEYS.METADATA_SCORE_RULES_VERSION, String(METADATA_SCORE_RULES_VERSION));
      this.logger.log(
        `[${RULES_CHECK_EVENT}] [end] currentVersion=${METADATA_SCORE_RULES_VERSION} durationMs=${Date.now() - startedAt} started=${started} saved=${completed} - score rules check finished`,
      );
    } catch (err) {
      const { errorClass, errorMessage } = this.parseError(err);
      this.logger.warn(
        `[${RULES_CHECK_EVENT}] [fail] currentVersion=${METADATA_SCORE_RULES_VERSION} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${errorMessage}" - score rules check failed`,
      );
    }
  }

  async getWeights(): Promise<MetadataScoreWeights> {
    return this.appSettings.getMetadataScoreWeights();
  }

  getRecalculationStatus(): MetadataRecalculationStatus {
    return { ...this.status };
  }

  async updateWeights(weights: MetadataScoreWeights): Promise<MetadataScoreWeights> {
    await this.appSettings.setMetadataScoreWeights(weights);
    this.requestRecalculation(MetadataRecalculationTrigger.WEIGHTS_UPDATE);
    return weights;
  }

  requestRecalculation(trigger: MetadataRecalculationTrigger): { started: boolean; status: MetadataRecalculationStatus } {
    if (this.runningPromise) {
      return { started: false, status: this.getRecalculationStatus() };
    }

    this.runningPromise = this.runRecalculation(trigger).finally(() => {
      this.runningPromise = null;
    });

    return { started: true, status: this.getRecalculationStatus() };
  }

  /**
   * Every metadata write ends here, so this is also where the change is announced: sooner, and a
   * rule on the score would be judged by the old one. A failed score does not undo the write, so the
   * change is announced either way.
   */
  async calculateAndSave(bookId: number): Promise<void> {
    try {
      await this.enqueueBookCalculation(bookId, async () => {
        const weights = await this.appSettings.getMetadataScoreWeights();
        await this.calculateAndSaveWithWeights(bookId, weights);
      });
    } finally {
      this.bookChanges.notify({ bookIds: [bookId] });
    }
  }

  /** Fork. {@link calculateAndSave}, then the score it saved, or null for a book with no metadata row. */
  async calculateSaveAndRead(bookId: number): Promise<number | null> {
    let score: number | null = null;
    try {
      await this.enqueueBookCalculation(bookId, async () => {
        const weights = await this.appSettings.getMetadataScoreWeights();
        score = await this.calculateAndSaveWithWeights(bookId, weights);
      });
    } finally {
      this.bookChanges.notify({ bookIds: [bookId] });
    }
    return score;
  }

  /** {@link calculateAndSave} for many books, announced as one change. Fork: one failing book no longer stops the rest; the first failure is thrown once all were tried. */
  async calculateAndSaveMany(bookIds: number[]): Promise<void> {
    const uniqueBookIds = [...new Set(bookIds)].filter((bookId) => Number.isInteger(bookId) && bookId > 0);
    if (uniqueBookIds.length === 0) return;

    try {
      const weights = await this.appSettings.getMetadataScoreWeights();
      let firstFailure: { reason: unknown } | null = null;
      for (let index = 0; index < uniqueBookIds.length; index += ON_DEMAND_WRITE_CONCURRENCY) {
        const chunk = uniqueBookIds.slice(index, index + ON_DEMAND_WRITE_CONCURRENCY);
        const outcomes = await Promise.allSettled(
          chunk.map((bookId) =>
            this.enqueueBookCalculation(bookId, async () => {
              await this.calculateAndSaveWithWeights(bookId, weights);
            }),
          ),
        );
        const failed = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
        if (failed && !firstFailure) firstFailure = { reason: failed.reason };
      }
      if (firstFailure) throw firstFailure.reason;
    } finally {
      this.bookChanges.notify({ bookIds: uniqueBookIds });
    }
  }

  /**
   * Fork. A series total is shared by every book in the series, so when one appears or is cleared each book whose main
   * series it is gets scored again. Skipped while Series total carries no weight, since no score reads it then.
   */
  async rescoreSeries(seriesIds: readonly number[]): Promise<void> {
    const ids = [...new Set(seriesIds)];
    if (ids.length === 0) return;
    const weights = await this.appSettings.getMetadataScoreWeights();
    if (!isMetadataScoreFieldScoring(weights.seriesTotal)) return;

    const startedAt = Date.now();
    let rescored = 0;
    let failedPages = 0;
    this.logger.log(`[${SERIES_RESCORE_EVENT}] [start] seriesIds=${ids.join(',')} - rescoring books after a series total changed`);
    try {
      let cursor = 0;
      while (true) {
        const bookIds = await this.repo.findBookIdsInMainSeries(ids, cursor, SERIES_RESCORE_PAGE_SIZE);
        if (bookIds.length === 0) break;
        // A book that fails keeps its old score until it is next saved or recalculated; the rest of the series still moves on.
        await this.calculateAndSaveMany(bookIds).catch(() => {
          failedPages += 1;
        });
        rescored += bookIds.length;
        cursor = bookIds[bookIds.length - 1];
      }
      this.logger.log(
        `[${SERIES_RESCORE_EVENT}] [end] seriesIds=${ids.join(',')} durationMs=${Date.now() - startedAt} rescored=${rescored} failedPages=${failedPages} - series books rescored`,
      );
    } catch (err) {
      const { errorClass, errorMessage } = this.parseError(err);
      this.logger.warn(
        `[${SERIES_RESCORE_EVENT}] [fail] seriesIds=${ids.join(',')} durationMs=${Date.now() - startedAt} rescored=${rescored} errorClass=${errorClass} error="${errorMessage}" - series books rescore failed`,
      );
    }
  }

  private async calculateAndSaveWithWeights(bookId: number, weights: MetadataScoreWeights): Promise<number | null> {
    const data = await this.repo.loadScoreData(bookId);
    if (!data) return null;
    const score = this.scorer.compute(data, weights);
    await this.repo.updateMetadataScore(bookId, score);
    return score;
  }

  private enqueueBookCalculation(bookId: number, calculate: () => Promise<void>): Promise<void> {
    const previous = this.pendingBookCalculations.get(bookId) ?? Promise.resolve();
    const calculation = previous.catch(() => undefined).then(calculate);
    this.pendingBookCalculations.set(bookId, calculation);

    return calculation.finally(() => {
      if (this.pendingBookCalculations.get(bookId) === calculation) {
        this.pendingBookCalculations.delete(bookId);
      }
    });
  }

  private async runRecalculation(trigger: MetadataRecalculationTrigger): Promise<void> {
    const startedAt = Date.now();
    this.status = {
      state: 'running',
      trigger,
      startedAt: new Date(startedAt),
      endedAt: null,
      processed: 0,
      succeeded: 0,
      failed: 0,
      error: null,
    };
    this.logger.log(`[${RECALCULATION_EVENT}] [start] trigger=${trigger} - metadata score recalculation started`);

    try {
      const weights = await this.appSettings.getMetadataScoreWeights();
      let cursor: number | null = null;
      while (true) {
        const page = await this.repo.loadScoreDataPage(cursor, RECALCULATION_PAGE_SIZE);
        if (page.rows.length === 0) break;

        for (let i = 0; i < page.rows.length; i += RECALCULATION_WRITE_CONCURRENCY) {
          const chunk = page.rows.slice(i, i + RECALCULATION_WRITE_CONCURRENCY);
          const outcomes = await Promise.all(chunk.map((row) => this.recalculateBook(row.bookId, row.data, weights)));
          this.status.processed += outcomes.length;
          this.status.succeeded += outcomes.filter((ok) => ok).length;
          this.status.failed += outcomes.filter((ok) => !ok).length;
        }

        cursor = page.nextCursor;
      }

      this.status = {
        ...this.status,
        state: 'completed',
        endedAt: new Date(),
      };
      this.logger.log(
        `[${RECALCULATION_EVENT}] [end] trigger=${trigger} durationMs=${Date.now() - startedAt} processed=${this.status.processed} succeeded=${this.status.succeeded} failed=${this.status.failed} - metadata score recalculation completed`,
      );
    } catch (err) {
      const { errorClass, errorMessage } = this.parseError(err);
      this.status = {
        ...this.status,
        state: 'failed',
        endedAt: new Date(),
        error: errorMessage,
      };
      this.logger.warn(
        `[${RECALCULATION_EVENT}] [fail] trigger=${trigger} durationMs=${Date.now() - startedAt} processed=${this.status.processed} succeeded=${this.status.succeeded} failed=${this.status.failed} errorClass=${errorClass} error="${errorMessage}" - metadata score recalculation failed`,
      );
    } finally {
      this.bookChanges.notify({ everyone: true });
    }
  }

  private async recalculateBook(bookId: number, data: ScoreData, weights: MetadataScoreWeights): Promise<boolean> {
    const startedAt = Date.now();
    try {
      const score = this.scorer.compute(data, weights);
      await this.repo.updateMetadataScore(bookId, score);
      return true;
    } catch (err) {
      const { errorClass, errorMessage } = this.parseError(err);
      this.logger.warn(
        `[${RECALCULATION_BOOK_EVENT}] [fail] bookId=${bookId} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${errorMessage}" - metadata score update failed`,
      );
      return false;
    }
  }

  private parseError(err: unknown): { errorClass: string; errorMessage: string } {
    if (err instanceof Error) {
      return {
        errorClass: err.constructor.name,
        errorMessage: this.sanitizeErrorMessage(err.message),
      };
    }

    return {
      errorClass: 'UnknownError',
      errorMessage: this.sanitizeErrorMessage(String(err)),
    };
  }

  private sanitizeErrorMessage(message: string): string {
    return message.replace(/[\r\n"]/g, ' ').slice(0, 200);
  }

  private makeInitialStatus(): MetadataRecalculationStatus {
    return {
      state: 'idle',
      trigger: null,
      startedAt: null,
      endedAt: null,
      processed: 0,
      succeeded: 0,
      failed: 0,
      error: null,
    };
  }
}
