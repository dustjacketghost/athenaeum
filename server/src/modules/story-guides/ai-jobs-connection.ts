import { Injectable, Logger, OnModuleInit, type Provider } from '@nestjs/common';
import type { AiFailureCode, AiFeatureId, AiJobSlotModel, AiSlot } from '@bookorbit/types';

import { AiBudgetService } from '../ai/ai-budget.service';
import { AiUserAllowanceService } from '../ai/ai-user-allowance.service';
import { AiClient } from '../ai/ai-client.service';
import type { AiRequest as AiClientRequest, AiSlotChoice } from '../ai/ai-client.types';
import { AiConnectionTestService } from '../ai/ai-connection-test.service';
import { AiConnectionService } from '../ai/ai-connection.service';
import { AiQuotaService } from '../ai/ai-quota.service';
import { AI_EVENTS, AiEventsService } from '../ai/ai-events.service';
import { AiJobsBridge } from '../ai/ai-jobs-bridge.service';
import { AiLedgerRepository } from '../ai/ai-ledger.repository';
import { AiSettingsService } from '../ai/ai-settings.service';
import { AiJobLifecycle } from '../ai-jobs/ai-job-lifecycle.service';
import { AiJobsService } from '../ai-jobs/ai-jobs.service';
import { AI_JOBS_PORTS, type AiHealthReason, type AiJobsPorts, type AiQuotaHold, type AiSlot as AiJobSlot } from '../ai-jobs/ai-jobs.ports';

/** A connection's failure as the reason a job pauses. */
export function healthReason(code: AiFailureCode | string | null): AiHealthReason {
  switch (code) {
    case 'key-rejected':
    case 'key-unreadable':
    case 'out-of-credit':
    case 'spend-limit':
    case 'unsupported-api-type':
      return 'provider-auth';
    case 'model-missing':
    case 'no-model':
      return 'model-missing';
    case 'quota':
      return 'quota';
    default:
      return 'provider-down';
  }
}

interface ConnectionsView {
  get(id: number): Promise<{ status: string; failingCode: AiFailureCode | null; quotas: Array<{ model: string }> }>;
}

/**
 * The jobs engine's ports, bound to the AI connection: requests go through `AiClient` on the
 * connection and model the job recorded, slots resolve from the settings, health reads the
 * connections' last known state (and tests them on Try again), and budgets reserve through
 * `AiBudgetService`.
 */
export function createAiJobsPorts(deps: {
  client: AiClient;
  budget: AiBudgetService;
  settings: AiSettingsService;
  connections: ConnectionsView;
  tests: Pick<AiConnectionTestService, 'testSaved'>;
  quotas: Pick<AiQuotaService, 'holding'>;
  usage: Pick<AiLedgerRepository, 'jobModels'>;
  allowances?: Pick<AiUserAllowanceService, 'payerAllowed'>;
}): AiJobsPorts {
  const { client, budget, settings, connections, tests, quotas, usage, allowances } = deps;

  /** The job's recorded choice, with the slot's current terms while it still names the same model. */
  async function choiceFor(slot: AiSlot, use: AiJobSlotModel | undefined): Promise<AiSlotChoice | undefined> {
    if (!use) return undefined;
    const current = await client.resolveSlot(slot).catch(() => null);
    // Fork: the slot's model and backups as settings have them now; a backup may lead once the job moved a model last.
    const known = [current, ...(current?.backups ?? [])].filter((choice): choice is AiSlotChoice => choice !== null);
    const termsOf = (entry: { connectionId: number; model: string }): AiSlotChoice => {
      const match = known.find((choice) => choice.connectionId === entry.connectionId && choice.model === entry.model);
      if (!match) return { slot, connectionId: entry.connectionId, model: entry.model, prices: null, jsonMode: 'auto' };
      return {
        slot,
        connectionId: match.connectionId,
        model: match.model,
        prices: match.prices,
        jsonMode: match.jsonMode,
        maxOutputTokens: match.maxOutputTokens,
      };
    };
    // The effort stays what the job recorded, so a level changed mid-build does not move it either.
    const own: AiSlotChoice = { ...termsOf(use), ...(use.effort ? { effort: use.effort } : {}) };
    if (use.backups?.length) own.backups = use.backups.map(termsOf);
    return own;
  }

  async function health(models: Parameters<AiJobsPorts['health']['check']>[1], retest: boolean): Promise<AiHealthReason | null> {
    for (const choice of Object.values(models)) {
      if (!choice) continue;
      if (retest) {
        const result = await tests.testSaved(choice.connectionId, choice.model).catch(() => null);
        if (!result) return 'slot-empty';
        if (!result.ok) return healthReason(result.steps.find((step) => step.ok === false)?.code ?? null);
        continue;
      }
      const connection = await connections.get(choice.connectionId).catch(() => null);
      if (!connection) return 'slot-empty';
      if (connection.status === 'failing') return healthReason(connection.failingCode);
      if (connection.quotas.some((wait) => wait.model === choice.model)) return 'quota';
    }
    return null;
  }

  /** The used-up quota that ends last among the job's models, since the job needs them all. */
  async function quota(models: Parameters<AiJobsPorts['health']['quota']>[1]): Promise<AiQuotaHold | null> {
    let latest: AiQuotaHold | null = null;
    for (const choice of Object.values(models)) {
      if (!choice) continue;
      const wait = await quotas.holding(choice.connectionId, choice.model);
      if (wait && (!latest || wait.until > latest.until)) latest = { until: wait.until, known: wait.known, since: wait.since };
    }
    return latest;
  }

  return {
    client: {
      async complete(request) {
        const use = await choiceFor(request.slot, request.use);
        return await client.complete({ ...request, use } as AiClientRequest);
      },
    },
    slots: {
      async resolve(_feature, slots) {
        const models: Awaited<ReturnType<AiJobsPorts['slots']['resolve']>>['models'] = {};
        const missing: AiJobSlot[] = [];
        for (const slot of slots) {
          const choice = await client.resolveSlot(slot).catch(() => null);
          if (choice) {
            models[slot] = {
              connectionId: choice.connectionId,
              model: choice.model,
              ...(choice.effort ? { effort: choice.effort } : {}),
              ...(choice.backups?.length ? { backups: choice.backups.map(({ connectionId, model }) => ({ connectionId, model })) } : {}),
            };
          } else missing.push(slot);
        }
        return { models, missing };
      },
    },
    health: {
      check: (_feature, models) => health(models, false),
      retest: (_feature, models) => health(models, true),
      quota: (_feature, models) => quota(models),
    },
    budget: {
      reserve: async (input) => {
        const { payer, ...reservation } = input;
        if (allowances && payer != null && !(await allowances.payerAllowed(payer))) return { ok: false, reason: 'budget' };
        return budget.reserve(reservation);
      },
      release: (jobId) => budget.release(jobId),
    },
    usage: {
      byModel: (jobIds) => usage.jobModels(jobIds),
    },
    settings: {
      async get(feature) {
        const features = await settings.features();
        const own = features[feature as AiFeatureId];
        return {
          enabled: own?.enabled ?? false,
          buildsAtOnce: own?.limits?.concurrentBuilds ?? 1,
          ...(own?.limits?.overEstimateFactor !== undefined ? { overEstimateFactor: own.limits.overEstimateFactor } : {}),
          allowedHours: own?.allowedHours ?? null,
        };
      },
    },
  };
}

export const AI_JOBS_PORTS_PROVIDER: Provider = {
  provide: AI_JOBS_PORTS,
  useFactory: (
    client: AiClient,
    budget: AiBudgetService,
    settings: AiSettingsService,
    connections: AiConnectionService,
    tests: AiConnectionTestService,
    quotas: AiQuotaService,
    usage: AiLedgerRepository,
    allowances: AiUserAllowanceService,
  ): AiJobsPorts => createAiJobsPorts({ client, budget, settings, connections, tests, quotas, usage, allowances }),
  inject: [
    AiClient,
    AiBudgetService,
    AiSettingsService,
    AiConnectionService,
    AiConnectionTestService,
    AiQuotaService,
    AiLedgerRepository,
    AiUserAllowanceService,
  ],
};

/**
 * The AI connection's side of the engine: what it asks about jobs, and resuming paused jobs as
 * soon as a connection, slot, budget, quota or feature switch changes, and starting queued ones as
 * soon as a feature's allowed hours do.
 */
@Injectable()
export class AiJobsConnection implements OnModuleInit {
  private readonly logger = new Logger(AiJobsConnection.name);

  constructor(
    private readonly bridge: AiJobsBridge,
    private readonly events: AiEventsService,
    private readonly jobs: AiJobsService,
    private readonly lifecycle: AiJobLifecycle,
  ) {}

  onModuleInit(): void {
    this.bridge.register({
      countUnfinishedJobsUsing: (connectionId) => this.jobs.countUnfinishedUsing(connectionId),
      liveJobIds: async (jobIds) => new Set(await this.jobs.unfinishedJobIds(jobIds)),
    });
    const resume = (): void => {
      this.lifecycle.resumePaused().catch((error: unknown) => {
        this.logger.warn(`[ai_jobs.resume] [fail] errorClass=${(error as Error)?.name ?? 'Error'} - resuming paused jobs failed`);
      });
    };
    for (const event of [
      AI_EVENTS.CONNECTION_HEALTHY,
      AI_EVENTS.SLOT_HEALTHY,
      AI_EVENTS.SLOTS_CHANGED,
      AI_EVENTS.BUDGET_CHANGED,
      AI_EVENTS.FEATURE_CHANGED,
      AI_EVENTS.QUOTA_CLEARED,
    ]) {
      this.events.on(event, resume);
    }
    this.events.on(AI_EVENTS.FEATURE_CHANGED, () => this.jobs.wake());
  }
}
