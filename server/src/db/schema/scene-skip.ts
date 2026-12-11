import { bigint, integer, jsonb, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core';

import type { SceneSkipSection, SkipScene } from '@bookorbit/types';

import { users } from './auth';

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
