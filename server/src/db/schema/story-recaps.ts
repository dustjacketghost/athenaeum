import { bigint, index, integer, jsonb, pgTable, serial, smallint, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';

import type { StoryCastMember } from '@bookorbit/types';

import { books } from './books';
import { bookSeries } from './series';

/**
 * Fork. A short recap of a book written from its story guide, keyed by the guide's text key like the
 * guide itself, so every copy of the same text shares it.
 */
export const storyRecaps = pgTable('story_recaps', {
  textKey: varchar('text_key', { length: 64 }).primaryKey(),
  /** When the guide it was written from was built; a newer guide makes the recap outdated. */
  guideBuiltAt: timestamp('guide_built_at', { withTimezone: true }).notNull(),
  text: text('text').notNull(),
  model: varchar('model', { length: 200 }),
  costMicros: bigint('cost_micros', { mode: 'number' }),
  writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
  /** The guide's people and groups for tappable names; null until worked out for an older recap. */
  cast: jsonb('cast').$type<StoryCastMember[]>(),
});

export type StoryRecapRow = typeof storyRecaps.$inferSelect;
export type NewStoryRecapRow = typeof storyRecaps.$inferInsert;

/**
 * Fork. "The story so far": one recap of a series' earlier books, written from their book recaps.
 * `sourceKey` fingerprints the book recaps it was written from, so a rewritten or newly written one
 * makes it outdated.
 */
export const storySoFar = pgTable(
  'story_so_far',
  {
    id: serial('id').primaryKey(),
    seriesId: integer('series_id')
      .notNull()
      .references(() => bookSeries.id, { onDelete: 'cascade' }),
    /** The last earlier book it covers. */
    throughBookId: integer('through_book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    sourceKey: varchar('source_key', { length: 64 }).notNull(),
    /** Every earlier book it was written from, recap or not, so a reader is only shown one they can see all of. */
    sourceBookIds: integer('source_book_ids').array().notNull(),
    bookCount: smallint('book_count').notNull(),
    text: text('text').notNull(),
    model: varchar('model', { length: 200 }),
    costMicros: bigint('cost_micros', { mode: 'number' }),
    writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('story_so_far_series_source_idx').on(table.seriesId, table.sourceKey),
    index('story_so_far_series_through_idx').on(table.seriesId, table.throughBookId, table.writtenAt),
  ],
);

export type StorySoFarRow = typeof storySoFar.$inferSelect;
export type NewStorySoFarRow = typeof storySoFar.$inferInsert;
