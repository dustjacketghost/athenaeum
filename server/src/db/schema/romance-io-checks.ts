import { integer, pgTable, real, timestamp, varchar } from 'drizzle-orm/pg-core';

import type { RomanceIoCheckOutcome } from '@bookorbit/types';

import { books } from './books';

/**
 * Fork. When a book was last looked up on Romance.io, and the spice level read there. The level is
 * kept so a change of the level that marks books explicit applies without asking Romance.io again.
 */
export const romanceIoChecks = pgTable('romance_io_checks', {
  bookId: integer('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  outcome: varchar('outcome', { length: 16 }).$type<RomanceIoCheckOutcome>().notNull(),
  romanceIoId: varchar('romance_io_id', { length: 64 }),
  level: real('level'),
  label: varchar('label', { length: 100 }),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  /** When someone set the book aside as one Romance.io will not have. It is not looked up again. */
  ignoredAt: timestamp('ignored_at', { withTimezone: true }),
});

export type RomanceIoCheckRow = typeof romanceIoChecks.$inferSelect;
export type NewRomanceIoCheckRow = typeof romanceIoChecks.$inferInsert;
