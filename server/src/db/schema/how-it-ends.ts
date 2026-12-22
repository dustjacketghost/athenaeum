import { bigint, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';
import { books } from './books';

/**
 * Fork. What happens in the rest of a book its reader gave up on. One per reader and book, since it
 * starts where that reader stopped.
 */
export const bookEndings = pgTable(
  'book_endings',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** `running`, `ready` or `failed`. */
    state: varchar('state', { length: 16 }).notNull(),
    /** The ebook section it starts from. */
    fromSection: integer('from_section').notNull(),
    ending: text('ending'),
    story: jsonb('story').$type<string[]>().notNull().default([]),
    done: smallint('done').notNull().default(0),
    total: smallint('total').notNull().default(0),
    missed: smallint('missed').notNull().default(0),
    error: text('error'),
    model: varchar('model', { length: 200 }),
    costMicros: bigint('cost_micros', { mode: 'number' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bookId] }), index('book_endings_book_id_idx').on(t.bookId)],
);

export type BookEndingRow = typeof bookEndings.$inferSelect;
export type NewBookEndingRow = typeof bookEndings.$inferInsert;
