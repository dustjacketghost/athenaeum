import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { STORY_GUIDE_FEATURE } from '@bookorbit/types';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { aiJobs, aiUsage } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** A guide gets a handful of runs at most; this only keeps a runaway subject from loading them all. */
export const MAX_REPORT_RUNS = 50;

export type ReportRunRow = Pick<typeof aiJobs.$inferSelect, 'id' | 'kind' | 'status' | 'models' | 'costMicros' | 'startedAt' | 'finishedAt'>;

export interface ReportUsageRow {
  jobId: string;
  slot: string;
  model: string;
  tries: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number | null;
}

@Injectable()
export class StoryGuideReportRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The runs of one guide generation up to when the guide was stored, oldest first. */
  async runs(subjectKey: string, generation: number, builtAt: Date): Promise<ReportRunRow[]> {
    const rows = await this.db
      .select({
        id: aiJobs.id,
        kind: aiJobs.kind,
        status: aiJobs.status,
        models: aiJobs.models,
        costMicros: aiJobs.costMicros,
        startedAt: aiJobs.startedAt,
        finishedAt: aiJobs.finishedAt,
      })
      .from(aiJobs)
      .where(
        and(
          eq(aiJobs.feature, STORY_GUIDE_FEATURE),
          eq(aiJobs.subjectKey, subjectKey),
          eq(aiJobs.generation, generation),
          lte(aiJobs.createdAt, builtAt),
        ),
      )
      .orderBy(desc(aiJobs.createdAt))
      .limit(MAX_REPORT_RUNS);
    return rows.reverse();
  }

  /** Each run's requests by slot and model, in the order the models were first sent to. */
  async usage(jobIds: readonly string[]): Promise<ReportUsageRow[]> {
    if (jobIds.length === 0) return [];
    const rows = await this.db
      .select({
        jobId: aiUsage.jobId,
        slot: aiUsage.slot,
        model: aiUsage.model,
        tries: sql<string>`count(*)`,
        failed: sql<string>`count(*) filter (where ${aiUsage.outcome} <> 'ok')`,
        inputTokens: sql<string>`coalesce(sum(${aiUsage.inputTokens}), 0)`,
        outputTokens: sql<string>`coalesce(sum(${aiUsage.outputTokens}), 0)`,
        costMicros: sql<string | null>`sum(${aiUsage.costMicros})`,
      })
      .from(aiUsage)
      .where(inArray(aiUsage.jobId, [...jobIds]))
      .groupBy(aiUsage.jobId, aiUsage.slot, aiUsage.model)
      .orderBy(asc(sql`min(${aiUsage.at})`));
    return rows.map((row) => ({
      jobId: row.jobId as string,
      slot: row.slot,
      model: row.model,
      tries: Number(row.tries),
      failed: Number(row.failed),
      inputTokens: Number(row.inputTokens),
      outputTokens: Number(row.outputTokens),
      costMicros: row.costMicros === null ? null : Number(row.costMicros),
    }));
  }
}
