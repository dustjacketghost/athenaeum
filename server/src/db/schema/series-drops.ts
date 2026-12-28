import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';

import type { ReadStatus } from '@bookorbit/types';

import { users } from './auth';
import { books } from './books';
import { bookSeries } from './series';

/** The New Releases follow a drop took away, kept so undoing the drop can put it back as it was. */
export type DroppedFollow = {
  name: string;
  authorHint: string | null;
  autoRequest: boolean;
  hardcoverIds: string[];
  audibleAsins: string[];
};

/**
 * Fork only. A series a reader gave up on by abandoning one of its books. While that book stays
 * abandoned, later books of the series, also ones added afterwards, are marked Not Interested.
 */
export const seriesDrops = pgTable(
  'series_drops',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    seriesId: integer('series_id')
      .notNull()
      .references(() => bookSeries.id, { onDelete: 'cascade' }),
    follow: jsonb('follow').$type<DroppedFollow>(),
    /** The reader had unfollowed the series themselves before, so undoing the drop must not forget that. */
    wasUnfollowed: boolean('was_unfollowed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('series_drops_user_book_uidx').on(t.userId, t.bookId),
    index('series_drops_book_id_idx').on(t.bookId),
    index('series_drops_series_id_idx').on(t.seriesId),
  ],
);

/** Fork only. Each book a drop marked, once: one the reader changes afterwards is never marked again. */
export const seriesDropBooks = pgTable(
  'series_drop_books',
  {
    dropId: integer('drop_id')
      .notNull()
      .references(() => seriesDrops.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    previousStatus: varchar('previous_status', { length: 20 }).$type<ReadStatus>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.dropId, t.bookId] }), index('series_drop_books_book_id_idx').on(t.bookId)],
);

export type SeriesDropRow = typeof seriesDrops.$inferSelect;
