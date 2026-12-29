import { sql } from 'drizzle-orm';
import { boolean, index, integer, pgTable, primaryKey, real, serial, text, timestamp, unique, varchar } from 'drizzle-orm/pg-core';

import type { StorygraphPendingLinkStatus, StorygraphRefusalReason } from '@bookorbit/types';

import { books } from './books';
import { users } from './auth';

export const storygraphUserSettings = pgTable('storygraph_user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })
    .unique(),
  sessionCookie: varchar('session_cookie', { length: 4096 }).notNull(),
  rememberToken: varchar('remember_token', { length: 4096 }).notNull(),
  enabled: boolean('enabled').notNull().default(true),
  bookSyncMode: varchar('book_sync_mode', { length: 20 }).notNull().default('all_eligible'),
  autoSyncOnStatusChange: boolean('auto_sync_on_status_change').notNull().default(true),
  autoSyncOnProgressUpdate: boolean('auto_sync_on_progress_update').notNull().default(true),
  excludedLibraryIds: integer('excluded_library_ids')
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

export const storygraphBookState = pgTable(
  'storygraph_book_state',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    storygraphBookId: varchar('storygraph_book_id', { length: 64 }),
    matchMethod: varchar('match_method', { length: 20 }),
    matchError: text('match_error'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastSyncedStatus: varchar('last_synced_status', { length: 20 }),
    lastSyncedProgress: real('last_synced_progress'),
    syncError: text('sync_error'),
    syncOverride: varchar('sync_override', { length: 20 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    unique('storygraph_book_state_user_book_uidx').on(t.userId, t.bookId),
    index('storygraph_book_state_book_id_idx').on(t.bookId),
    index('storygraph_book_state_user_sync_override_idx').on(t.userId, t.syncOverride, t.bookId),
    index('storygraph_book_state_user_sync_error_idx')
      .on(t.userId, t.bookId)
      .where(sql`${t.syncError} is not null`),
  ],
);

export type StorygraphUserSetting = typeof storygraphUserSettings.$inferSelect;
export type NewStorygraphUserSetting = typeof storygraphUserSettings.$inferInsert;
export type StorygraphBookState = typeof storygraphBookState.$inferSelect;
export type NewStorygraphBookState = typeof storygraphBookState.$inferInsert;

/**
 * Fork. Links a person asked for that StoryGraph would not confirm at the time, kept to try again.
 * The foreign key is to the sign-in rather than the user, so disconnecting StoryGraph clears them.
 */
export const storygraphPendingLinks = pgTable(
  'storygraph_pending_links',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => storygraphUserSettings.userId, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    storygraphBookId: varchar('storygraph_book_id', { length: 64 }).notNull(),
    status: varchar('status', { length: 16 }).$type<StorygraphPendingLinkStatus>().notNull().default('waiting'),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
    lastTriedAt: timestamp('last_tried_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.bookId] }),
    index('storygraph_pending_links_book_id_idx').on(t.bookId),
    index('storygraph_pending_links_user_status_idx').on(t.userId, t.status, t.lastTriedAt),
  ],
);

/** Fork. Whether StoryGraph is answering a person's sign-in, and when it is tried next. No row means nothing was noted yet. */
export const storygraphAccess = pgTable(
  'storygraph_access',
  {
    userId: integer('user_id')
      .primaryKey()
      .references(() => storygraphUserSettings.userId, { onDelete: 'cascade' }),
    refusalReason: varchar('refusal_reason', { length: 16 }).$type<StorygraphRefusalReason>(),
    refusalStatus: integer('refusal_status'),
    refusedSince: timestamp('refused_since', { withTimezone: true }),
    lastRefusedAt: timestamp('last_refused_at', { withTimezone: true }),
    lastAnsweredAt: timestamp('last_answered_at', { withTimezone: true }),
    tries: integer('tries').notNull().default(0),
    nextTryAt: timestamp('next_try_at', { withTimezone: true }),
  },
  (t) => [index('storygraph_access_next_try_at_idx').on(t.nextTryAt)],
);

export type StorygraphPendingLinkRow = typeof storygraphPendingLinks.$inferSelect;
export type StorygraphAccessRow = typeof storygraphAccess.$inferSelect;
