import { boolean, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

import type { ExplicitSource } from '@bookorbit/types';

import { bookFiles, books } from './books';

/**
 * Fork. Whether a book has explicit sexual content, and who decided. A book with no row has never
 * been marked either way. A person's choice is kept as a row too, so a later scan does not mark
 * over it; a later scan that finds no scenes clears any flag.
 */
export const bookExplicitFlags = pgTable('book_explicit_flags', {
  bookId: integer('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  explicit: boolean('explicit').notNull(),
  source: varchar('source', { length: 16 }).$type<ExplicitSource>().notNull(),
  /** The EPUB whose scene skip scan marked the book. */
  fileId: integer('file_id').references(() => bookFiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type BookExplicitFlagRow = typeof bookExplicitFlags.$inferSelect;
