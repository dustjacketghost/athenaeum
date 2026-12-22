import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { audiobookProgress, bookEndings, bookFiles, readingProgress, type BookEndingRow } from '../../db/schema';
import type { EndingCostHistory } from './how-it-ends-estimate';

type Db = NodePgDatabase<typeof schema>;

export interface EndingFile {
  id: number;
  bookId: number;
  format: string | null;
  role: string;
}

/** One saved position of a reader in a copy of the book. */
export interface EndingSpot {
  /** The ebook file the position is in; null for an audiobook's. */
  fileId: number | null;
  /** From 0 to 100. */
  percentage: number;
  cfi: string | null;
  at: Date;
}

export type EndingResult = Pick<BookEndingRow, 'state' | 'ending' | 'story' | 'done' | 'missed' | 'error' | 'model' | 'costMicros'>;

@Injectable()
export class HowItEndsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(userId: number, bookId: number): Promise<BookEndingRow | null> {
    const [row] = await this.db
      .select()
      .from(bookEndings)
      .where(and(eq(bookEndings.userId, userId), eq(bookEndings.bookId, bookId)))
      .limit(1);
    return row ?? null;
  }

  /** The book's other linked editions, such as the ebook of an audiobook. */
  async linkedBookIds(bookId: number): Promise<number[]> {
    const result = await this.db.execute<{ book_id: number }>(sql`
      select other.book_id
      from book_links own
      join book_links other on other.group_id = own.group_id and other.book_id <> own.book_id
      where own.book_id = ${bookId}
      order by other.book_id`);
    return result.rows.map((row) => row.book_id);
  }

  files(bookIds: readonly number[]): Promise<EndingFile[]> {
    return this.db
      .select({ id: bookFiles.id, bookId: bookFiles.bookId, format: bookFiles.format, role: bookFiles.role })
      .from(bookFiles)
      .where(inArray(bookFiles.bookId, [...bookIds]))
      .orderBy(bookFiles.sortOrder, bookFiles.id);
  }

  /** The reader's latest position in any of these copies, whichever they read or listened to last. */
  async latestSpot(userId: number, bookIds: readonly number[]): Promise<EndingSpot | null> {
    const [[read], [heard]] = await Promise.all([
      this.db
        .select({
          fileId: readingProgress.bookFileId,
          percentage: readingProgress.percentage,
          cfi: readingProgress.cfi,
          at: readingProgress.lastReadAt,
        })
        .from(readingProgress)
        .innerJoin(bookFiles, eq(bookFiles.id, readingProgress.bookFileId))
        .where(and(eq(readingProgress.userId, userId), inArray(bookFiles.bookId, [...bookIds]), gt(readingProgress.percentage, 0)))
        .orderBy(desc(readingProgress.lastReadAt))
        .limit(1),
      this.db
        .select({ percentage: audiobookProgress.percentage, at: audiobookProgress.updatedAt })
        .from(audiobookProgress)
        .where(and(eq(audiobookProgress.userId, userId), inArray(audiobookProgress.bookId, [...bookIds]), gt(audiobookProgress.percentage, 0)))
        .orderBy(desc(audiobookProgress.updatedAt))
        .limit(1),
    ]);
    if (heard && (!read || heard.at > read.at)) return { fileId: null, percentage: heard.percentage, cfi: null, at: heard.at };
    return read ?? null;
  }

  /** Starts a summary unless one is being written for this reader and book; null when one is. */
  async start(row: { userId: number; bookId: number; fromSection: number; total: number }): Promise<BookEndingRow | null> {
    const fresh = {
      state: 'running',
      fromSection: row.fromSection,
      total: row.total,
      ending: null,
      story: [],
      done: 0,
      missed: 0,
      error: null,
      model: null,
      costMicros: null,
      finishedAt: null,
    };
    const [saved] = await this.db
      .insert(bookEndings)
      .values({ userId: row.userId, bookId: row.bookId, ...fresh })
      .onConflictDoUpdate({
        target: [bookEndings.userId, bookEndings.bookId],
        set: { ...fresh, startedAt: sql`now()` },
        setWhere: ne(bookEndings.state, 'running'),
      })
      .returning();
    return saved ?? null;
  }

  async progress(userId: number, bookId: number, done: number): Promise<void> {
    await this.db
      .update(bookEndings)
      .set({ done })
      .where(and(eq(bookEndings.userId, userId), eq(bookEndings.bookId, bookId), eq(bookEndings.state, 'running')));
  }

  async finish(userId: number, bookId: number, values: EndingResult): Promise<void> {
    await this.db
      .update(bookEndings)
      .set({ ...values, finishedAt: sql`now()` })
      .where(and(eq(bookEndings.userId, userId), eq(bookEndings.bookId, bookId)));
  }

  /** What finished summaries by `model` cost, for estimating the next one. */
  async costHistory(model: string): Promise<EndingCostHistory> {
    const [row] = await this.db
      .select({
        summaries: sql<number>`count(*)::int`,
        stretches: sql<number>`coalesce(sum(${bookEndings.total}), 0)::int`,
        costMicros: sql<number>`coalesce(sum(${bookEndings.costMicros}), 0)::float8`,
      })
      .from(bookEndings)
      .where(and(eq(bookEndings.state, 'ready'), eq(bookEndings.model, model), isNotNull(bookEndings.costMicros)));
    return row ?? { summaries: 0, stretches: 0, costMicros: 0 };
  }

  /** Summaries a restart cut off can be asked for again. */
  async failStale(): Promise<number> {
    const rows = await this.db
      .update(bookEndings)
      .set({ state: 'failed', error: 'The server restarted while this was being written.', finishedAt: sql`now()` })
      .where(eq(bookEndings.state, 'running'))
      .returning({ bookId: bookEndings.bookId });
    return rows.length;
  }
}
