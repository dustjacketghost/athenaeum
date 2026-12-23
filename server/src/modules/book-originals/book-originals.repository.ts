import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookFileOriginals, bookFiles, type BookFileOriginalRow, type NewBookFileOriginalRow } from '../../db/schema';

@Injectable()
export class BookOriginalsRepository {
  constructor(@Inject(DB) private readonly db: NodePgDatabase<typeof schema>) {}

  async findFileIdsByPath(absolutePaths: string[]): Promise<Map<string, number>> {
    if (absolutePaths.length === 0) return new Map();
    const rows = await this.db
      .select({ id: bookFiles.id, absolutePath: bookFiles.absolutePath })
      .from(bookFiles)
      .where(inArray(bookFiles.absolutePath, absolutePaths));
    return new Map(rows.map((row) => [row.absolutePath, row.id]));
  }

  /** The first record of a file is the one that stays. */
  async insert(rows: NewBookFileOriginalRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(bookFileOriginals).values(rows).onConflictDoNothing({ target: bookFileOriginals.bookFileId });
  }

  async findByBookId(bookId: number): Promise<BookFileOriginalRow[]> {
    const rows = await this.db
      .select({ original: bookFileOriginals })
      .from(bookFileOriginals)
      .innerJoin(bookFiles, eq(bookFiles.id, bookFileOriginals.bookFileId))
      .where(eq(bookFiles.bookId, bookId))
      .orderBy(asc(bookFileOriginals.filedAt), asc(bookFileOriginals.bookFileId));
    return rows.map((row) => row.original);
  }
}
