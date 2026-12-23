import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { BookDockMetadata } from '@bookorbit/types';

import { bookFiles } from './books';

/**
 * Fork. What a file was like when it left the Book Dock, before filing renamed it: its own name, the
 * folder it sat in and the details it brought. Written once and never changed afterwards, so a wrong
 * metadata match can still be traced back and undone. Follows the file when books are merged or moved.
 */
export const bookFileOriginals = pgTable(
  'book_file_originals',
  {
    bookFileId: integer('book_file_id')
      .primaryKey()
      .references(() => bookFiles.id, { onDelete: 'cascade' }),
    fileName: varchar('file_name', { length: 500 }).notNull(),
    /** Below the dock it was in, with `/` between folders. Null for a file that sat loose. */
    folder: text('folder'),
    format: varchar('format', { length: 20 }),
    /**
     * What the library search looks in: the file name without its extension. An audiobook in many
     * tracks has its folder's name here once, since "Chapter 1" would find every such book.
     */
    searchName: varchar('search_name', { length: 500 }),
    /** Read from inside the file. Only on the first file of each format. */
    fileMetadata: jsonb('file_metadata').$type<BookDockMetadata>(),
    /** What the Book Dock had for a folder with an Audiobookshelf metadata.json, where that file's details win. */
    absMetadata: jsonb('abs_metadata').$type<BookDockMetadata>(),
    filedAt: timestamp('filed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('book_file_originals_search_name_trgm_idx').using('gin', sql`public.bookorbit_unaccent(${t.searchName}) gin_trgm_ops`)],
);

export type BookFileOriginalRow = typeof bookFileOriginals.$inferSelect;
export type NewBookFileOriginalRow = typeof bookFileOriginals.$inferInsert;
