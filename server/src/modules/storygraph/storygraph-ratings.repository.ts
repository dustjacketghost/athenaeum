import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { NewStorygraphRatingCheckRow, StorygraphRatingCheckRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** Fork: the StoryGraph ratings switch and the record of which books were looked up. */
@Injectable()
export class StorygraphRatingsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async isEnabled(userId: number): Promise<boolean> {
    const [row] = await this.db
      .select({ enabled: schema.storygraphRatingSettings.enabled })
      .from(schema.storygraphRatingSettings)
      .where(eq(schema.storygraphRatingSettings.userId, userId))
      .limit(1);
    return row?.enabled ?? true;
  }

  async setEnabled(userId: number, enabled: boolean): Promise<void> {
    await this.db
      .insert(schema.storygraphRatingSettings)
      .values({ userId, enabled })
      .onConflictDoUpdate({ target: schema.storygraphRatingSettings.userId, set: { enabled, updatedAt: new Date() } });
  }

  /** People who connected StoryGraph and left ratings on: the ones a scheduled pass runs for. */
  async findUserIdsToRun(): Promise<number[]> {
    const rows = await this.db
      .select({ userId: schema.storygraphUserSettings.userId })
      .from(schema.storygraphUserSettings)
      .leftJoin(schema.storygraphRatingSettings, eq(schema.storygraphRatingSettings.userId, schema.storygraphUserSettings.userId))
      .where(
        and(
          ne(schema.storygraphUserSettings.sessionCookie, ''),
          ne(schema.storygraphUserSettings.rememberToken, ''),
          or(isNull(schema.storygraphRatingSettings.enabled), eq(schema.storygraphRatingSettings.enabled, true)),
        ),
      )
      .orderBy(schema.storygraphUserSettings.userId);
    return rows.map((row) => row.userId);
  }

  async findCheck(bookId: number): Promise<StorygraphRatingCheckRow | undefined> {
    const [row] = await this.db.select().from(schema.storygraphRatingChecks).where(eq(schema.storygraphRatingChecks.bookId, bookId)).limit(1);
    return row;
  }

  async findChecks(bookIds: number[]): Promise<StorygraphRatingCheckRow[]> {
    if (bookIds.length === 0) return [];
    return this.db.select().from(schema.storygraphRatingChecks).where(inArray(schema.storygraphRatingChecks.bookId, bookIds));
  }

  async saveCheck(row: NewStorygraphRatingCheckRow): Promise<void> {
    const checkedAt = row.checkedAt ?? new Date();
    await this.db
      .insert(schema.storygraphRatingChecks)
      .values({ ...row, checkedAt })
      .onConflictDoUpdate({
        target: schema.storygraphRatingChecks.bookId,
        set: { userId: row.userId, storygraphBookId: row.storygraphBookId, outcome: row.outcome, checkedAt },
      });
  }

  /** Makes the next pass look the book up again, still knowing which StoryGraph book its rating came from. */
  async expireCheck(bookId: number): Promise<void> {
    await this.db
      .update(schema.storygraphRatingChecks)
      .set({ checkedAt: new Date(0) })
      .where(eq(schema.storygraphRatingChecks.bookId, bookId));
  }

  /** Books with a saved rating that this person's sign-in last looked up, however that last look went. */
  async countRated(userId: number, provider: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(schema.storygraphRatingChecks)
      .innerJoin(schema.bookCommunityRatings, eq(schema.bookCommunityRatings.bookId, schema.storygraphRatingChecks.bookId))
      .where(
        and(
          eq(schema.storygraphRatingChecks.userId, userId),
          eq(schema.bookCommunityRatings.provider, provider),
          isNotNull(schema.bookCommunityRatings.rating),
        ),
      );
    return row?.value ?? 0;
  }

  async findRating(bookId: number, provider: string): Promise<number | null> {
    const [row] = await this.db
      .select({ rating: schema.bookCommunityRatings.rating })
      .from(schema.bookCommunityRatings)
      .where(and(eq(schema.bookCommunityRatings.bookId, bookId), eq(schema.bookCommunityRatings.provider, provider)))
      .limit(1);
    return row?.rating ?? null;
  }
}
