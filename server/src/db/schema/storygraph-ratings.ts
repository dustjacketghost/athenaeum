import { boolean, index, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

import type { StorygraphRatingOutcome } from '@bookorbit/types';

import { users } from './auth';
import { books } from './books';

/**
 * Fork. When a book was last looked up on StoryGraph for its average rating, and how that went.
 * One row per book, since the rating belongs to the book whoever's sign-in read it; the rating
 * itself is kept in book_community_ratings under the provider "storygraph".
 */
export const storygraphRatingChecks = pgTable(
  'storygraph_rating_checks',
  {
    bookId: integer('book_id')
      .primaryKey()
      .references(() => books.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    storygraphBookId: varchar('storygraph_book_id', { length: 64 }),
    outcome: varchar('outcome', { length: 16 }).$type<StorygraphRatingOutcome>().notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('storygraph_rating_checks_user_outcome_idx').on(t.userId, t.outcome)],
);

/** Fork. A person's switch for reading StoryGraph ratings. No row means on. */
export const storygraphRatingSettings = pgTable('storygraph_rating_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});

export type StorygraphRatingCheckRow = typeof storygraphRatingChecks.$inferSelect;
export type NewStorygraphRatingCheckRow = typeof storygraphRatingChecks.$inferInsert;
