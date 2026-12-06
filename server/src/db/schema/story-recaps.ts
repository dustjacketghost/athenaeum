import { bigint, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';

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
});

export type StoryRecapRow = typeof storyRecaps.$inferSelect;
export type NewStoryRecapRow = typeof storyRecaps.$inferInsert;
