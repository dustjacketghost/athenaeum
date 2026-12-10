import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { aiJobs, aiUsage, userAiAllowances, users } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export interface AiAllowanceHolder {
  userId: number;
  username: string;
  isSuperuser: boolean;
  /** Null when the person has no limit. */
  monthlyLimitMicros: number | null;
}

/** Fork. Per-person monthly AI limits, and what each person spent. */
@Injectable()
export class AiUserAllowanceRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async holder(userId: number): Promise<AiAllowanceHolder | null> {
    const [row] = await this.db
      .select({
        userId: users.id,
        username: users.username,
        isSuperuser: users.isSuperuser,
        monthlyLimitMicros: userAiAllowances.monthlyLimitMicros,
      })
      .from(users)
      .leftJoin(userAiAllowances, eq(userAiAllowances.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    if (!row) return null;
    return { ...row, monthlyLimitMicros: row.monthlyLimitMicros === null ? null : Number(row.monthlyLimitMicros) };
  }

  /** Who started a build; null for a job nobody started or one that is gone. */
  async jobOwner(jobId: string): Promise<number | null> {
    const [row] = await this.db.select({ requestedBy: aiJobs.requestedBy }).from(aiJobs).where(eq(aiJobs.id, jobId)).limit(1);
    return row?.requestedBy ?? null;
  }

  /** Everything one person spent this month: their own requests and the builds they started. */
  async spentMicros(month: string, userId: number): Promise<number> {
    const startedBuilds = this.db
      .select({ id: sql`${aiJobs.id}::text` })
      .from(aiJobs)
      .where(eq(aiJobs.requestedBy, userId));
    const [row] = await this.db
      .select({ costMicros: sql<number>`coalesce(sum(${aiUsage.costMicros}), 0)::bigint` })
      .from(aiUsage)
      .where(and(eq(aiUsage.month, month), or(eq(aiUsage.userId, userId), sql`${aiUsage.jobId} in (${startedBuilds})`)));
    return Number(row?.costMicros ?? 0);
  }

  async setLimit(userId: number, monthlyLimitMicros: number | null): Promise<void> {
    if (monthlyLimitMicros === null) {
      await this.db.delete(userAiAllowances).where(eq(userAiAllowances.userId, userId));
      return;
    }
    await this.db
      .insert(userAiAllowances)
      .values({ userId, monthlyLimitMicros })
      .onConflictDoUpdate({ target: userAiAllowances.userId, set: { monthlyLimitMicros, updatedAt: new Date() } });
  }

  /** Marks the month as told; false when it already was, so only one caller sends the notice. */
  async claimNotice(userId: number, month: string): Promise<boolean> {
    const rows = await this.db
      .update(userAiAllowances)
      .set({ notifiedMonth: month })
      .where(and(eq(userAiAllowances.userId, userId), or(isNull(userAiAllowances.notifiedMonth), ne(userAiAllowances.notifiedMonth, month))))
      .returning({ userId: userAiAllowances.userId });
    return rows.length > 0;
  }
}
