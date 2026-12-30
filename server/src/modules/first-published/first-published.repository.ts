import { Inject, Injectable } from '@nestjs/common';
import { and, asc, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import type * as schema from '../../db/schema';
import { bookMetadata } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

const FILLABLE = and(
  isNull(bookMetadata.originalPublishedYear),
  sql`${bookMetadata.publishedYear} between 1000 and 2200`,
  // A magazine issue has a date of its own, not a first edition.
  isNull(bookMetadata.seriesOrderDate),
  sql`not ('originalPublishedYear' = any(${bookMetadata.lockedFields}))`,
);

@Injectable()
export class FirstPublishedRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Gives the next blank books their published year. `updatedAt` stays put: Kobo sync reads it, and
   * moving it would send every book to every Kobo again for a year it does not show.
   */
  async fillBatch(afterBookId: number, limit: number): Promise<{ filled: number; lastBookId: number | null }> {
    const rows = await this.db
      .select({ bookId: bookMetadata.bookId })
      .from(bookMetadata)
      .where(and(gt(bookMetadata.bookId, afterBookId), FILLABLE))
      .orderBy(asc(bookMetadata.bookId))
      .limit(limit);
    if (rows.length === 0) return { filled: 0, lastBookId: null };

    const bookIds = rows.map((row) => row.bookId);
    const filled = await this.db
      .update(bookMetadata)
      .set({ originalPublishedYear: sql`${bookMetadata.publishedYear}`, updatedAt: sql`${bookMetadata.updatedAt}` })
      .where(and(inArray(bookMetadata.bookId, bookIds), FILLABLE))
      .returning({ bookId: bookMetadata.bookId });
    return { filled: filled.length, lastBookId: bookIds.at(-1)! };
  }
}
