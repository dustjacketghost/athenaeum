import { Injectable, Logger } from '@nestjs/common';
import type {
  AiJobKind,
  AiJobModels,
  AiJobStatus,
  StoryGuideBuildReport,
  StoryGuideBuildReportResponse,
  StoryGuideReportModel,
  StoryGuideReportRole,
} from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { StoryGuidesService } from '../story-guides/story-guides.service';
import { StoryGuideReportRepository, type ReportRunRow, type ReportUsageRow } from './story-guide-report.repository';

const SLOT_ORDER = ['fast', 'careful'];
const ROLE_ORDER: StoryGuideReportRole[] = ['main', 'backup-1', 'backup-2', 'earlier'];

function dollars(micros: number | null): number | null {
  return micros === null ? null : micros / 1_000_000;
}

function addMicros(total: number | null, more: number | null): number | null {
  if (more === null) return total;
  return (total ?? 0) + more;
}

/** Where a model stood in its slot, judged by the newest run that named it there. */
export function roleOf(slot: string, model: string, runs: readonly ReportRunRow[]): StoryGuideReportRole {
  for (let index = runs.length - 1; index >= 0; index--) {
    const use = (runs[index].models as AiJobModels | null)?.[slot as keyof AiJobModels];
    if (!use) continue;
    if (use.model === model) return 'main';
    const backup = use.backups?.findIndex((entry) => entry.model === model) ?? -1;
    if (backup === 0) return 'backup-1';
    if (backup === 1) return 'backup-2';
  }
  return 'earlier';
}

/** Totals by slot and model over every run, ordered slot by slot with the main model first. */
export function buildReport(builtAt: Date, runs: readonly ReportRunRow[], usage: readonly ReportUsageRow[]): StoryGuideBuildReport {
  const byModel = new Map<string, StoryGuideReportModel & { costMicros: number | null }>();
  for (const row of usage) {
    const key = `${row.slot}\u0000${row.model}`;
    const found = byModel.get(key);
    if (found) {
      found.tries += row.tries;
      found.failed += row.failed;
      found.inputTokens += row.inputTokens;
      found.outputTokens += row.outputTokens;
      found.costMicros = addMicros(found.costMicros, row.costMicros);
      continue;
    }
    byModel.set(key, {
      slot: row.slot,
      model: row.model,
      role: roleOf(row.slot, row.model, runs),
      tries: row.tries,
      failed: row.failed,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      cost: null,
      costMicros: row.costMicros,
    });
  }
  const slotRank = (slot: string) => (SLOT_ORDER.includes(slot) ? SLOT_ORDER.indexOf(slot) : SLOT_ORDER.length);
  const models = [...byModel.values()]
    .sort((a, b) => slotRank(a.slot) - slotRank(b.slot) || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
    .map(({ costMicros, ...model }) => ({ ...model, cost: dollars(costMicros) }));
  const totalMicros = [...byModel.values()].reduce<number | null>((total, model) => addMicros(total, model.costMicros), null);
  return {
    builtAt: builtAt.toISOString(),
    runs: runs.map((run) => ({
      kind: run.kind as AiJobKind,
      status: run.status as AiJobStatus,
      startedAt: run.startedAt?.toISOString() ?? null,
      finishedAt: run.finishedAt?.toISOString() ?? null,
      cost: dollars(run.costMicros),
    })),
    models,
    tries: models.reduce((sum, model) => sum + model.tries, 0),
    failed: models.reduce((sum, model) => sum + model.failed, 0),
    cost: dollars(totalMicros),
  };
}

/**
 * Fork. Which models built a book's story guide and what each cost, read from the usage ledger.
 * A guide can take more than one run: Try again and Build after Dismiss reuse what earlier runs of
 * the same generation paid for, so those runs count too.
 */
@Injectable()
export class StoryGuideReportService {
  private readonly logger = new Logger(StoryGuideReportService.name);

  constructor(
    private readonly guides: StoryGuidesService,
    private readonly repository: StoryGuideReportRepository,
  ) {}

  async report(bookId: number, fileId: number | undefined, user: RequestUser): Promise<StoryGuideBuildReportResponse> {
    const place = await this.guides.place(bookId, fileId, user);
    const artifact = place?.artifact;
    if (!place?.key || !artifact || artifact.origin) return { report: null };
    const startedAt = Date.now();
    try {
      const runs = await this.repository.runs(place.key, artifact.generation, artifact.builtAt);
      const usage = await this.repository.usage(runs.map((run) => run.id));
      return { report: buildReport(artifact.builtAt, runs, usage) };
    } catch (error) {
      this.logger.error(
        `[story_guide.build_report] [fail] bookId=${bookId} userId=${user.id} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - build report failed`,
      );
      throw error;
    }
  }
}
