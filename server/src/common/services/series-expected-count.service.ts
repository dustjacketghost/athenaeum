import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { MetadataCandidate } from '@bookorbit/types';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookSeries, bookSeriesMemberships } from '../../db/schema';
import { sanitizeLogValue } from '../utils/log-sanitize.utils';
import { normalizeSeriesTotalBooks } from '../utils/series-total-books.utils';
import { SeriesIdentityService } from './series-identity.service';

type Db = NodePgDatabase<typeof schema>;
type ExpectedCountExecutor = Pick<Db, 'select' | 'update'>;

type PendingCount = {
  displayName: string;
  total: number;
  provider: string;
};

/** Fork: told which series gained a total or lost one. */
export type SeriesTotalsListener = (seriesIds: number[]) => void | Promise<void>;

type CountEntry = {
  seriesName: string | null | undefined;
  totalBooks: unknown;
  source: string;
};

/** Source marker for a total the file declared itself, as opposed to a metadata provider. */
export const EMBEDDED_SERIES_TOTAL_SOURCE = 'embedded';

/** Source marker for a total a person typed in the metadata editor. */
export const MANUAL_SERIES_TOTAL_SOURCE = 'manual';

/** Fork: source marker for a total raised to the highest book number the library holds. */
export const LIBRARY_SERIES_TOTAL_SOURCE = 'library';

/**
 * Fork: a membership that counts toward a series total: a whole-numbered volume. Novellas (2.5),
 * chapters and issues sit outside the count a provider reports.
 */
export const COUNTS_TOWARD_SERIES_TOTAL = and(
  sql`${bookSeriesMemberships.seriesIndex} ~ '^[0-9]+$'`,
  or(isNull(bookSeriesMemberships.seriesUnit), eq(bookSeriesMemberships.seriesUnit, 'volume')),
);

/** Fork: the highest whole volume number among a series' memberships. */
export const HIGHEST_SERIES_NUMBER = sql<string | null>`max(${bookSeriesMemberships.seriesIndex}::numeric)`;

@Injectable()
export class SeriesExpectedCountService {
  private readonly logger = new Logger(SeriesExpectedCountService.name);
  private readonly totalsListeners = new Set<SeriesTotalsListener>();

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly seriesIdentity: SeriesIdentityService,
  ) {}

  /**
   * Fork: whether a series has a total at all is part of every member book's metadata score, so the scorer listens here.
   * Only a total appearing or being cleared is announced; raising one that exists changes no score.
   */
  onTotalsAppearedOrCleared(listener: SeriesTotalsListener): () => void {
    this.totalsListeners.add(listener);
    return () => this.totalsListeners.delete(listener);
  }

  /** Fork: call once the change is committed; a caller working in a transaction announces after it. */
  announceTotalsAppearedOrCleared(seriesIds: Iterable<number>): void {
    const ids = [...new Set(seriesIds)];
    if (ids.length === 0) return;
    for (const listener of this.totalsListeners) {
      void Promise.resolve()
        .then(() => listener(ids))
        .catch((err: unknown) => {
          const e = err instanceof Error ? err : new Error(String(err));
          this.logger.warn(
            `[series.expectedCount] [fail] seriesCount=${ids.length} errorClass=${e.name} error="${sanitizeLogValue(e.message)}" - series total listener failed`,
          );
        });
    }
  }

  /**
   * Records how many books each provider believes a series holds. Only annotates series that
   * already exist locally, so browsing metadata for a series nobody owns never creates a row.
   *
   * Never throws: a series total is ancillary to the metadata refresh that produced it, and
   * failing to store one must not fail the refresh.
   */
  async recordFromCandidates(candidates: readonly MetadataCandidate[], executor: ExpectedCountExecutor = this.db): Promise<number> {
    return this.recordEntries(
      candidates.map((candidate) => ({ seriesName: candidate.seriesName, totalBooks: candidate.seriesTotalBooks, source: candidate.provider })),
      executor,
    );
  }

  /**
   * Records a total a book file declared about its own series, as ComicInfo.xml Count does.
   * Shares every rule with the provider path: never creates an unowned series, and only raises
   * the stored total, so scanning a series whose files disagree settles on the same answer
   * whatever order the files happen to be read in.
   */
  async record(
    seriesName: string | null | undefined,
    totalBooks: unknown,
    source: string = EMBEDDED_SERIES_TOTAL_SOURCE,
    executor: ExpectedCountExecutor = this.db,
  ): Promise<number> {
    return this.recordEntries([{ seriesName, totalBooks, source }], executor);
  }

  /**
   * Applies a total a person typed in the metadata editor. Three things separate it from the
   * automated paths: null clears the value, a smaller total still wins because the person is
   * stating the length outright, and failures propagate so a save cannot silently do nothing.
   *
   * The row is shared, so this changes the total every user sees for the series.
   *
   * `previousSeriesIds` are the series the book was in before the save, the only rows whose total
   * an editor showed. Both editors send null for a row added during the edit, which means "not
   * given", so a null only clears one of these. An unchanged total is left alone, so re-saving a
   * provider's total keeps its source.
   */
  async setManual(
    seriesName: string | null | undefined,
    expectedBookCount: number | null,
    executor: ExpectedCountExecutor = this.db,
    options: { previousSeriesIds?: ReadonlySet<number> } = {},
  ): Promise<boolean> {
    const displayName = this.seriesIdentity.normalizeDisplayName(seriesName);
    if (!displayName) return false;

    const seriesId = await this.seriesIdentity.findIdByName(displayName, executor, 'books');
    if (seriesId == null) return false;
    return this.setManualForSeries(seriesId, expectedBookCount, executor, options);
  }

  /** Fork: {@link setManual} for an exact series, since two series can share a name. */
  async setManualForSeries(
    seriesId: number,
    expectedBookCount: number | null,
    executor: ExpectedCountExecutor = this.db,
    options: { previousSeriesIds?: ReadonlySet<number>; appearedOrCleared?: Set<number> } = {},
  ): Promise<boolean> {
    const total = expectedBookCount === null ? null : (normalizeSeriesTotalBooks(expectedBookCount) ?? null);
    if (total === null && options.previousSeriesIds && !options.previousSeriesIds.has(seriesId)) return true;

    const values = {
      expectedBookCount: total,
      expectedBookCountSource: total === null ? null : MANUAL_SERIES_TOTAL_SOURCE,
      expectedBookCountUpdatedAt: new Date(),
    };
    // Fork: an empty total and a set one are written apart, so the scorer hears only of a total appearing or clearing.
    const flipped = await executor
      .update(bookSeries)
      .set(values)
      .where(and(eq(bookSeries.id, seriesId), total === null ? isNotNull(bookSeries.expectedBookCount) : isNull(bookSeries.expectedBookCount)))
      .returning({ id: bookSeries.id });
    if (total !== null && flipped.length === 0) {
      await executor
        .update(bookSeries)
        .set(values)
        .where(and(eq(bookSeries.id, seriesId), ne(bookSeries.expectedBookCount, total)));
    }

    if (flipped.length > 0) this.reportAppearedOrCleared([seriesId], executor, options.appearedOrCleared);
    if (total !== null) await this.followLibraryNumbers([seriesId], executor);
    return true;
  }

  /**
   * Fork: keeps a known series total at least as high as the highest book number the library
   * holds, so adding book 5 to a series a provider counted as 4 reads "5 of 5", not "5 of 4".
   * Raise-only like the provider path: lowering would need the total it replaced, which is not
   * kept, and a raise-only rule gives the same answer whatever order concurrent saves land in.
   * A total raised by a mistyped number is corrected by typing the total. Series with no total
   * are left alone: nothing claimed a length, and inventing one would mark every series complete.
   */
  async followLibraryNumbers(seriesIds: readonly number[], executor: ExpectedCountExecutor = this.db): Promise<number> {
    const ids = [...new Set(seriesIds)];
    if (ids.length === 0) return 0;

    const rows = await executor
      .select({
        seriesId: bookSeries.id,
        expected: bookSeries.expectedBookCount,
        highest: HIGHEST_SERIES_NUMBER,
      })
      .from(bookSeries)
      .innerJoin(bookSeriesMemberships, and(eq(bookSeriesMemberships.seriesId, bookSeries.id), COUNTS_TOWARD_SERIES_TOTAL))
      .where(and(inArray(bookSeries.id, ids), isNotNull(bookSeries.expectedBookCount)))
      .groupBy(bookSeries.id, bookSeries.expectedBookCount);

    let updated = 0;
    for (const row of rows) {
      const highest = row.highest == null ? undefined : normalizeSeriesTotalBooks(Number(row.highest));
      if (highest === undefined || row.expected == null || row.expected >= highest) continue;

      const written = await executor
        .update(bookSeries)
        .set({ expectedBookCount: highest, expectedBookCountSource: LIBRARY_SERIES_TOTAL_SOURCE, expectedBookCountUpdatedAt: new Date() })
        .where(and(eq(bookSeries.id, row.seriesId), lt(bookSeries.expectedBookCount, highest)))
        .returning({ id: bookSeries.id });
      updated += written.length;
    }
    return updated;
  }

  private async recordEntries(entries: readonly CountEntry[], executor: ExpectedCountExecutor): Promise<number> {
    try {
      return await this.applyEntries(entries, executor);
    } catch (err) {
      const e = err as Error;
      this.logger.warn(
        `[series.expectedCount] [fail] errorClass=${e.name} error="${sanitizeLogValue(e.message)}" - could not record series totals; metadata refresh unaffected`,
      );
      return 0;
    }
  }

  private async applyEntries(entries: readonly CountEntry[], executor: ExpectedCountExecutor): Promise<number> {
    const pending = this.collectPendingCounts(entries);
    if (pending.size === 0) return 0;

    let updated = 0;
    const touched: number[] = [];
    for (const entry of pending.values()) {
      const seriesId = await this.seriesIdentity.findIdByName(entry.displayName, executor, 'books');
      if (seriesId == null) continue;

      // Raise-only, evaluated in SQL so concurrent scans cannot race a read-then-write.
      // Without it the stored total depends on which file or provider was seen last: two comics
      // in one series tagged with different Counts would flip the value on every rescan.
      // Equality is excluded by the same comparison, so no-op writes still never churn updatedAt.
      // Fork: a first total and a raise are written apart, so the scorer hears only of a first one.
      const values = {
        expectedBookCount: entry.total,
        expectedBookCountSource: entry.provider,
        expectedBookCountUpdatedAt: new Date(),
      };
      const first = await executor
        .update(bookSeries)
        .set(values)
        .where(and(eq(bookSeries.id, seriesId), isNull(bookSeries.expectedBookCount)))
        .returning({ id: bookSeries.id });
      const raised =
        first.length > 0
          ? []
          : await executor
              .update(bookSeries)
              .set(values)
              .where(and(eq(bookSeries.id, seriesId), lt(bookSeries.expectedBookCount, entry.total)))
              .returning({ id: bookSeries.id });

      updated += first.length + raised.length;
      // Announced as soon as it is written: a later failure in this call must not lose it, and a retry finds the total set.
      if (first.length > 0) this.reportAppearedOrCleared([seriesId], executor);
      // Even when the total was already stored: a follow-up that failed last time gets another go.
      touched.push(seriesId);
    }

    await this.followLibraryNumbers(touched, executor);
    return updated;
  }

  /** Fork: announced at once outside a transaction; inside one, collected for the caller to announce after commit. */
  private reportAppearedOrCleared(seriesIds: readonly number[], executor: ExpectedCountExecutor, collector?: Set<number>): void {
    if (seriesIds.length === 0) return;
    if (executor === this.db) {
      this.announceTotalsAppearedOrCleared(seriesIds);
      return;
    }
    for (const id of seriesIds) collector?.add(id);
  }

  /**
   * Keyed by normalized name so two providers naming the same series differently still collapse.
   * The larger total wins, both here within a batch and against the stored value in
   * {@link applyEntries}: the source counting novellas and companion volumes is usually the
   * complete picture, undercounting silently hides the gaps this feature exists to surface, and
   * taking the maximum is the only rule that makes the result independent of scan order.
   * {@link setManual} is the escape hatch when a person needs to lower or clear it.
   */
  private collectPendingCounts(entries: readonly CountEntry[]): Map<string, PendingCount> {
    const pending = new Map<string, PendingCount>();

    for (const entry of entries) {
      const total = normalizeSeriesTotalBooks(entry.totalBooks);
      if (total === undefined) continue;

      const displayName = this.seriesIdentity.normalizeDisplayName(entry.seriesName);
      const key = this.seriesIdentity.normalizeName(displayName);
      if (!displayName || !key) continue;

      const existing = pending.get(key);
      if (!existing || total > existing.total) {
        pending.set(key, { displayName, total, provider: entry.source });
      }
    }

    return pending;
  }
}
