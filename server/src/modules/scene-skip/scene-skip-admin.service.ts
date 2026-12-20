import { Injectable } from '@nestjs/common';
import type { SceneSkipList, SceneSkipState, SceneSkipSummary } from '@bookorbit/types';

import { SceneSkipRepository, type SceneSkipListFilter } from './scene-skip.repository';

const STATES = new Set<SceneSkipState>(['none', 'running', 'ready', 'failed']);

function dollars(micros: number | null): number | null {
  return micros === null ? null : micros / 1_000_000;
}

/** Fork. Every scene skip scan so far, and what they cost, for the Jobs area. */
@Injectable()
export class SceneSkipAdminService {
  constructor(private readonly repository: SceneSkipRepository) {}

  async list(filter: SceneSkipListFilter): Promise<SceneSkipList> {
    const { rows, total } = await this.repository.list(filter);
    return {
      total,
      items: rows.map((row) => ({
        key: row.key,
        bookId: row.bookId,
        fileId: row.fileId,
        title: row.title,
        state: STATES.has(row.state as SceneSkipState) ? (row.state as SceneSkipState) : 'failed',
        scenes: row.state === 'ready' ? row.scenes : 0,
        done: row.done,
        total: row.total,
        model: row.model,
        cost: dollars(row.costMicros),
        error: row.error,
        startedAt: row.startedAt.toISOString(),
        finishedAt: row.finishedAt?.toISOString() ?? null,
        startedBy: row.startedBy,
      })),
    };
  }

  async summary(): Promise<SceneSkipSummary> {
    const summary = await this.repository.summary();
    return {
      scans: summary.scans,
      ready: summary.ready,
      failed: summary.failed,
      running: summary.running,
      withScenes: summary.withScenes,
      cost: summary.costMicros / 1_000_000,
      medianCost: dollars(summary.medianCostMicros),
      models: summary.models.map((model) => ({ model: model.model, scans: model.scans, averageCost: dollars(model.averageCostMicros) })),
    };
  }
}
