import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import type { NewReleaseDetails } from '@bookorbit/types';

import { users } from './auth';
import { bookRequests } from './book-requests';
import { books } from './books';
import { authors } from './metadata';
import { bookSeries } from './series';

/**
 * Fork only. An author or series one user follows for books that are not out yet. Matched to
 * releases by `nameKey`, so a follow keeps working when the library's author or series row goes.
 */
export const releaseFollows = pgTable(
  'release_follows',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 10 }).notNull(),
    name: varchar('name', { length: 500 }).notNull(),
    nameKey: varchar('name_key', { length: 500 }).notNull(),
    authorId: integer('author_id').references(() => authors.id, { onDelete: 'set null' }),
    seriesId: integer('series_id').references(() => bookSeries.id, { onDelete: 'set null' }),
    /** For a series, its author when followed, so a same-named series by someone else is not mixed in. */
    authorHint: varchar('author_hint', { length: 500 }),
    /** For a series, request its new books for the user whatever their New Releases setting says. */
    autoRequest: boolean('auto_request').notNull().default(false),
    /** For a series, ids of some of its books on each site, so it is found by id before the library has a book of it. */
    hardcoverIds: text('hardcover_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    audibleAsins: text('audible_asins')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('release_follows_user_kind_key_uidx').on(t.userId, t.kind, t.nameKey),
    index('release_follows_kind_key_idx').on(t.kind, t.nameKey),
    check('release_follows_kind_chk', sql`${t.kind} IN ('author', 'series')`),
  ],
);

/**
 * Fork only. Names a user chose to stop following, so Follow all (and following an author's other
 * names) does not quietly follow them again. Cleared when they follow that name themselves.
 */
export const releaseUnfollows = pgTable(
  'release_unfollows',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 10 }).notNull(),
    name: varchar('name', { length: 500 }).notNull(),
    nameKey: varchar('name_key', { length: 500 }).notNull(),
    authorId: integer('author_id').references(() => authors.id, { onDelete: 'set null' }),
    seriesId: integer('series_id').references(() => bookSeries.id, { onDelete: 'set null' }),
    /** For a series the user gave up on: its books are not requested through a followed author either. */
    skipRequests: boolean('skip_requests').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.nameKey] }), check('release_unfollows_kind_chk', sql`${t.kind} IN ('author', 'series')`)],
);

/**
 * Fork only. When each followed name was last looked up. One row per name however many people
 * follow it, so the weekly check visits it once.
 */
export const releaseChecks = pgTable(
  'release_checks',
  {
    kind: varchar('kind', { length: 10 }).notNull(),
    nameKey: varchar('name_key', { length: 500 }).notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
    found: integer('found').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.kind, t.nameKey] }), index('release_checks_checked_at_idx').on(t.checkedAt)],
);

/** What a release's card shows beyond the list, and when it was looked up. */
export type StoredReleaseDetails = NewReleaseDetails & { checkedAt: string };

/**
 * Fork only. A book that is not out yet, found for some follow. Shared by every user: who sees it
 * is worked out from their follows. Dates are confirmed full dates or null; `sources` keeps what
 * each source reported, so a later check can confirm or drop a date.
 */
export const upcomingReleases = pgTable(
  'upcoming_releases',
  {
    id: serial('id').primaryKey(),
    workKey: varchar('work_key', { length: 600 }).notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    authors: text('authors').array().notNull(),
    authorKeys: text('author_keys').array().notNull(),
    seriesName: varchar('series_name', { length: 500 }),
    seriesKey: varchar('series_key', { length: 500 }),
    /** Every series name key it was found under. Sites and libraries name a series differently, and each follow matches its own. */
    seriesKeys: text('series_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    seriesIndex: real('series_index'),
    coverUrl: varchar('cover_url', { length: 2048 }),
    isbn13: varchar('isbn13', { length: 13 }),
    asin: varchar('asin', { length: 20 }),
    ebookDate: date('ebook_date', { mode: 'string' }),
    audiobookDate: date('audiobook_date', { mode: 'string' }),
    releaseDate: date('release_date', { mode: 'string' }),
    sources: jsonb('sources')
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Summary, narrators and length, looked up when somebody opens the book's card. */
    details: jsonb('details').$type<StoredReleaseDetails>(),
    ownedBookId: integer('owned_book_id').references(() => books.id, { onDelete: 'set null' }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('upcoming_releases_work_key_uidx').on(t.workKey),
    index('upcoming_releases_series_key_idx').on(t.seriesKey),
    index('upcoming_releases_series_keys_idx').using('gin', t.seriesKeys),
    index('upcoming_releases_author_keys_idx').using('gin', t.authorKeys),
    index('upcoming_releases_release_date_idx').on(t.releaseDate),
  ],
);

/** Fork only. What one user did with one release: asked for it, or hid it. */
export const releaseUserStates = pgTable(
  'release_user_states',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    releaseId: integer('release_id')
      .notNull()
      .references(() => upcomingReleases.id, { onDelete: 'cascade' }),
    state: varchar('state', { length: 12 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.releaseId] }), check('release_user_states_state_chk', sql`${t.state} IN ('requested', 'dismissed')`)],
);

/** Fork only. A user's own New Releases choices; no row means the defaults. */
export const releaseUserSettings = pgTable(
  'release_user_settings',
  {
    userId: integer('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    delivery: varchar('delivery', { length: 10 }),
    retentionDays: smallint('retention_days').notNull().default(30),
  },
  (t) => [
    check('release_user_settings_delivery_chk', sql`${t.delivery} IS NULL OR ${t.delivery} IN ('suggest', 'request', 'series')`),
    check('release_user_settings_retention_chk', sql`${t.retentionDays} IN (15, 30, 60, 90)`),
  ],
);

/** Fork only. Requests a user made from Discover, so its settings can list the recent ones. */
export const discoverRequests = pgTable(
  'discover_requests',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requestId: integer('request_id')
      .notNull()
      .references(() => bookRequests.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.requestId] }),
    index('discover_requests_user_created_idx').on(t.userId, t.createdAt),
    index('discover_requests_request_id_idx').on(t.requestId),
  ],
);
