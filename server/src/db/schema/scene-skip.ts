import { bigint, index, integer, jsonb, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core';

import type { SceneSkipSection, SkipScene } from '@bookorbit/types';

import { users } from './auth';
import { bookFiles, books } from './books';

/**
 * Fork. The sex scenes found in a book's EPUB, so the app can skip them in the audiobook. Keyed by
 * the text key story guides use, so every copy of the same text shares one scan.
 */
export const sceneSkipScans = pgTable('scene_skip_scans', {
  textKey: varchar('text_key', { length: 64 }).primaryKey(),
  /** `running`, `ready` or `failed`. */
  state: varchar('state', { length: 16 }).notNull(),
  scenes: jsonb('scenes').$type<SkipScene[]>().notNull().default([]),
  sections: jsonb('sections').$type<SceneSkipSection[]>().notNull().default([]),
  done: smallint('done').notNull().default(0),
  /** Passages the model turned down or could not read. Null for scans from before this was kept. */
  missed: smallint('missed'),
  total: smallint('total').notNull().default(0),
  error: text('error'),
  model: varchar('model', { length: 200 }),
  costMicros: bigint('cost_micros', { mode: 'number' }),
  startedBy: integer('started_by').references(() => users.id, { onDelete: 'set null' }),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

export type SceneSkipScanRow = typeof sceneSkipScans.$inferSelect;
export type NewSceneSkipScanRow = typeof sceneSkipScans.$inferInsert;

/**
 * Fork. Books waiting for a scan someone asked for from the website, scanned one at a time in the
 * order asked. A row stays until its scan ends, so a restart picks the queue up again.
 */
export const sceneSkipQueue = pgTable(
  'scene_skip_queue',
  {
    bookId: integer('book_id')
      .primaryKey()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** The EPUB to scan; the book's first one when null. */
    fileId: integer('file_id').references(() => bookFiles.id, { onDelete: 'cascade' }),
    /** Who asked, and pays for the scan. A queued book whose asker is deleted is skipped. */
    requestedBy: integer('requested_by').references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('scene_skip_queue_created_at_idx').on(t.createdAt)],
);

export type SceneSkipQueueRow = typeof sceneSkipQueue.$inferSelect;
