import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import * as schema from '../../db/schema';
import { bookMetadata, type BookDockFileRow } from '../../db/schema';
import { isMerged, isMergePrimary } from './book-dock-merge';

type Db = NodePgDatabase<typeof schema>;

export interface JoinedBookDetails {
  description: string | null;
  publishedDate: string | null;
  publishedYear: number | null;
}

/**
 * Fork: a file filed into a folder that already belongs to a book leaves that book's details alone,
 * which used to drop the date and description it was given without a word. They now fill the ones the
 * book does not have. Locked fields stay empty, and a date never moves a book to another year.
 *
 * Resolves true when something was filled.
 */
export async function fillJoinedBookDetails(db: Db, bookId: number, details: JoinedBookDetails): Promise<boolean> {
  const filled: boolean[] = [];
  if (details.description) {
    filled.push(await fill(db, bookId, 'description', { description: details.description }, noText(bookMetadata.description)));
  }
  if (details.publishedDate || details.publishedYear !== null) {
    const undated = isNull(bookMetadata.publishedYear);
    const sameYear =
      details.publishedDate !== null && details.publishedYear !== null ? eq(bookMetadata.publishedYear, details.publishedYear) : undefined;
    filled.push(
      await fill(
        db,
        bookId,
        'publishedYear',
        { publishedDate: details.publishedDate, publishedYear: details.publishedYear },
        // A precision means the date is a magazine issue's, already as exact as it gets.
        and(isNull(bookMetadata.publishedDate), isNull(bookMetadata.publishedDatePrecision), or(undated, sameYear))!,
      ),
    );
  }
  return filled.includes(true);
}

/** The other files of a merged item bring no details of their own: the main file's are the book's. */
export function bringsOwnDetails(row: Pick<BookDockFileRow, 'id' | 'mergedIntoId'>): boolean {
  return !isMerged(row) || isMergePrimary(row);
}

async function fill(
  db: Db,
  bookId: number,
  lockField: 'description' | 'publishedYear',
  values: Partial<typeof bookMetadata.$inferInsert>,
  missing: SQL,
): Promise<boolean> {
  const unlocked = sql`NOT (${lockField} = ANY(${bookMetadata.lockedFields}))`;
  const rows = await db
    .update(bookMetadata)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(bookMetadata.bookId, bookId), missing, unlocked))
    .returning({ bookId: bookMetadata.bookId });
  return rows.length > 0;
}

function noText(column: typeof bookMetadata.description): SQL {
  return sql`coalesce(btrim(${column}), '') = ''`;
}
