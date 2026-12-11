import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookExplicitFlags, type BookExplicitFlagRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export interface ScannedBookFile {
  bookId: number;
  fileId: number;
}

@Injectable()
export class ExplicitContentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(bookId: number): Promise<BookExplicitFlagRow | null> {
    const [row] = await this.db.select().from(bookExplicitFlags).where(eq(bookExplicitFlags.bookId, bookId)).limit(1);
    return row ?? null;
  }

  async setManual(bookId: number, explicit: boolean): Promise<BookExplicitFlagRow> {
    const [row] = await this.db
      .insert(bookExplicitFlags)
      .values({ bookId, explicit, source: 'manual', fileId: null })
      .onConflictDoUpdate({
        target: bookExplicitFlags.bookId,
        set: { explicit, source: 'manual', fileId: null, updatedAt: sql`now()` },
      })
      .returning();
    return row;
  }

  /** Marks books the scan found scenes in. A book that already has a decision keeps it. Returns the books newly marked. */
  async markScanned(files: readonly ScannedBookFile[]): Promise<number[]> {
    if (files.length === 0) return [];
    const byBook = new Map<number, number>();
    for (const file of files) if (!byBook.has(file.bookId)) byBook.set(file.bookId, file.fileId);
    const rows = await this.db
      .insert(bookExplicitFlags)
      .values([...byBook].map(([bookId, fileId]) => ({ bookId, explicit: true, source: 'scene_skip' as const, fileId })))
      .onConflictDoNothing()
      .returning({ bookId: bookExplicitFlags.bookId });
    return rows.map((row) => row.bookId);
  }

  /** Book titles for the review notice. */
  async titles(bookIds: readonly number[]): Promise<Map<number, string | null>> {
    if (bookIds.length === 0) return new Map();
    const rows = await this.db
      .select({ bookId: schema.bookMetadata.bookId, title: schema.bookMetadata.title })
      .from(schema.bookMetadata)
      .where(inArray(schema.bookMetadata.bookId, [...bookIds]));
    return new Map(rows.map((row) => [row.bookId, row.title]));
  }
}
