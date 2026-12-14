import { sql } from 'drizzle-orm';
import { boolean, index, integer, pgTable, serial, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';
import { books } from './books';

/** Fork. Who books are written for, youngest first. Shared by every library. */
export const ageGroups = pgTable(
  'age_groups',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 64 }).notNull(),
    /** Shown when hovering the badge, such as "Ages 12 to 18". */
    ages: varchar('ages', { length: 120 }),
    /** An Iconify id from the website's bundled set. */
    icon: varchar('icon', { length: 120 }),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('age_groups_name_lower_uidx').on(sql`lower(${t.name})`)],
);

/** Fork. A book's one age group. A book with no row has none. */
export const bookAgeGroups = pgTable(
  'book_age_groups',
  {
    bookId: integer('book_id')
      .primaryKey()
      .references(() => books.id, { onDelete: 'cascade' }),
    ageGroupId: integer('age_group_id')
      .notNull()
      .references(() => ageGroups.id, { onDelete: 'cascade' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('book_age_groups_age_group_id_idx').on(t.ageGroupId)],
);

/** Fork. The age groups an administrator hid from one person. No row means they see every book. */
export const userAgeGroupLimits = pgTable('user_age_group_limits', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  hiddenAgeGroupIds: integer('hidden_age_group_ids')
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  hideUnassigned: boolean('hide_unassigned').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type AgeGroupRow = typeof ageGroups.$inferSelect;
export type BookAgeGroupRow = typeof bookAgeGroups.$inferSelect;
export type UserAgeGroupLimitRow = typeof userAgeGroupLimits.$inferSelect;
