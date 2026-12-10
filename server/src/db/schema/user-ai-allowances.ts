import { bigint, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';

/** Fork. What one person may spend on AI each month. No row means no limit. */
export const userAiAllowances = pgTable('user_ai_allowances', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  monthlyLimitMicros: bigint('monthly_limit_micros', { mode: 'number' }).notNull(),
  /** The month the admins were last told this person's allowance ran out, so they hear once a month. */
  notifiedMonth: varchar('notified_month', { length: 7 }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UserAiAllowanceRow = typeof userAiAllowances.$inferSelect;
