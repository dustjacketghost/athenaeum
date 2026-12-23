import { Inject, Injectable } from '@nestjs/common';
import type { AiDailyHours, AiJobFailureReason, AiJobModels, AiJobPauseReason, AiJobSkipReason, AiJobSlotModel } from '@bookorbit/types';

import { dailyHoursOpenAt } from '../../common/utils/daily-hours.utils';
import type { AiJobRow, NewAiArtifactRow, NewAiStepTimingRow } from '../../db/schema';
import {
  AiJobFailure,
  AiJobPause,
  AiUnitSkipped,
  slotsOf,
  type AiFeature,
  type AiJobInfo,
  type AiRunContext,
  type AiStep,
  type AiStepContext,
  type AiStepRequest,
  type AiSubject,
  type AiUnit,
} from './ai-feature';
import { artifactPayload } from './ai-artifact-payload';
import { AiFeatureRegistry } from './ai-feature.registry';
import { unitFingerprint, upstreamDigest } from './ai-fingerprint';
import { AiJobActivityService } from './ai-job-activity.service';
import { AiJobChecks } from './ai-job-checks.service';
import { AiJobRepository } from './ai-job.repository';
import { AiJobStepRepository, type CachedUnit, type CacheScope } from './ai-job-step.repository';
import {
  AI_JOBS_CUT_SHORT_LIMIT,
  AI_JOBS_FALLBACK_DEMOTE_AFTER,
  AI_JOBS_MIN_COVERAGE,
  AI_JOBS_OVER_ESTIMATE_FACTOR,
  AI_JOBS_PROVIDER_DOWN_GIVE_UP_RUNS,
  AI_JOBS_STATE_CHECK_MS,
  AI_JOBS_UNIT_CONCURRENCY,
} from './ai-jobs.constants';
import {
  AI_JOBS_PORTS,
  aiErrorCode,
  aiErrorCutShort,
  aiErrorSpent,
  aiProviderMessage,
  type AiFeatureSettings,
  type AiJobsPorts,
  type AiResult,
  type AiSlot,
  type AiUsage,
} from './ai-jobs.ports';

export type AiArtifactValues = Omit<NewAiArtifactRow, 'jobId' | 'builtAt' | 'copyOf' | 'origin'>;

/** How long a model step took for the units this run sent itself, saved once the job completes. */
export type AiStepTiming = Omit<NewAiStepTimingRow, 'id' | 'createdAt'>;

export type AiRunOutcome =
  | { kind: 'completed'; artifact: AiArtifactValues; timings: AiStepTiming[] }
  /** `stalled`: the job's own requests ended it `provider-down` before a model step finished a unit; the worker counts it. */
  | { kind: 'paused'; reason: AiJobPauseReason; detail: string | null; stalled?: boolean }
  /** `providerMessage`: the provider's own words when it refused a request, for those who manage AI. */
  /** `cause` (fork): for `low-coverage`, why most of the step's units were left out. */
  | {
      kind: 'failed';
      reason: AiJobFailureReason;
      detail: string | null;
      step: string | null;
      providerMessage?: string;
      cause?: AiJobSkipReason;
    }
  /** The allowed hours ended; the job waits in the queue for the next ones. */
  | { kind: 'outside-hours' }
  /** Cancelled, or no longer this worker's: whoever moved the job owns what happens next. */
  | { kind: 'stopped' };

const PAUSE_CODES = new Set<string>(['off', 'slot-empty', 'budget', 'provider-auth', 'model-missing', 'provider-down', 'quota']);
const PROGRESS_EVERY_MS = 1_000;

/** Stops the run without a state change: the job was cancelled or another worker owns it now. */
class AiRunStopped extends Error {
  override readonly name = 'AiRunStopped';
}

/** Ends the run where it is: the feature's allowed hours are over. */
class AiOutsideHours extends Error {
  override readonly name = 'AiOutsideHours';
}

/** A failure inside one step, so the outcome can name it. */
class AiStepError extends Error {
  override readonly name = 'AiStepError';

  constructor(
    readonly step: string,
    override readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

/**
 * Runs one claimed job: the run-time checks, then each step in order, reusing every unit the step
 * cache already holds under the same fingerprint, then the artifact. It decides the outcome; the
 * worker records it.
 */
@Injectable()
export class AiJobRunner {
  constructor(
    private readonly registry: AiFeatureRegistry,
    private readonly jobs: AiJobRepository,
    private readonly steps: AiJobStepRepository,
    private readonly checks: AiJobChecks,
    private readonly activity: AiJobActivityService,
    @Inject(AI_JOBS_PORTS) private readonly ports: AiJobsPorts,
  ) {}

  async run(row: AiJobRow, owner: string, controller: AbortController): Promise<AiRunOutcome> {
    const finished = new FinishedUnits(row, owner, this.jobs);
    try {
      return await this.execute(row, owner, controller, finished);
    } catch (error) {
      return outcomeOf(error, controller.signal, { finishedAny: finished.any, stalledRuns: row.stalledRuns });
    }
  }

  private async execute(row: AiJobRow, owner: string, controller: AbortController, finished: FinishedUnits): Promise<AiRunOutcome> {
    const feature = this.registry.get(row.feature);
    if (!feature) throw new AiJobFailure('error', `No feature ${row.feature} on this server`);
    const { subject } = await this.checks.verify(row, feature);
    const { models, overEstimateFactor } = await this.prepare(row, owner, feature);
    const run = new JobRun(row, owner, feature, subject, models, controller, this.jobs, overEstimateFactor, finished);

    for (const [index, step] of feature.steps.entries()) {
      if (index > 0) {
        await this.checks.verify(row, feature);
        const settings = await this.ports.settings.get(feature.id);
        if (!settings.enabled) throw new AiJobPause('off');
        run.overEstimateFactor = overEstimateFactorOf(settings);
      }
      try {
        await this.runStep(run, step);
      } catch (error) {
        throw error instanceof AiStepError ? error : new AiStepError(step.id, error);
      }
    }
    return { kind: 'completed', artifact: await this.assemble(run), timings: run.timings };
  }

  /** The switch, the slots' models (recorded the first time, kept after), their health and the budget. */
  private async prepare(row: AiJobRow, owner: string, feature: AiFeature): Promise<{ models: AiJobModels; overEstimateFactor: number }> {
    const settings = await this.ports.settings.get(feature.id);
    if (!settings.enabled) throw new AiJobPause('off');
    const slots = slotsOf(feature);
    let models: AiJobModels = row.models ?? {};
    if (slots.some((slot) => !models[slot])) {
      const resolved = await this.ports.slots.resolve(feature.id, slots);
      if (resolved.missing.length > 0) throw new AiJobPause('slot-empty');
      models = { ...models, ...resolved.models };
      if (!(await this.jobs.setModels(row.id, owner, models))) throw new AiRunStopped();
      await this.activity.record(row.id, 'info', null, 'models_recorded', modelSummary(models));
    }
    const health = await this.ports.health.check(feature.id, models);
    if (health) throw new AiJobPause(health);
    const reservation = await this.ports.budget.reserve({
      jobId: row.id,
      feature: feature.id,
      amount: row.estimate?.cost ?? null,
      payer: row.requestedBy,
    });
    if (!reservation.ok) throw new AiJobPause('budget');
    return { models, overEstimateFactor: overEstimateFactorOf(settings) };
  }

  private async runStep(run: JobRun, step: AiStep): Promise<void> {
    const context = run.context();
    const units = step.units(context);
    validateUnits(step, units);
    const upstream = upstreamDigest(step.dependsOn.map((id) => ({ id, data: { results: run.results(id), skipped: run.skipped(id) } })));
    const model = step.slot ? (run.models[step.slot]?.model ?? null) : null;
    // Fork: a unit left out is kept under every model it was tried on, so adding a backup tries it again.
    const chain = step.slot ? chainKey(run.models[step.slot]) : null;
    const scope: CacheScope = { feature: run.feature.id, subjectKey: run.row.subjectKey, step: step.id };
    const fingerprint = (unit: AiUnit): UnitPrints => {
      const own = step.fingerprint(run.context(), unit);
      const print = (key: string | null) =>
        unitFingerprint({ feature: run.feature.id, step: step.id, version: step.version, model: key, generation: run.row.generation, upstream, own });
      const ok = print(model);
      return { ok, skipped: chain ? print(chain) : ok };
    };
    const progress = run.progress(step.id, units.length);
    await progress.start();
    const startedAt = Date.now();
    let reused = 0;
    let ran = 0;
    let lanes = 1;

    if (step.sequential) {
      for (const unit of units) {
        run.throwIfStopped();
        const print = fingerprint(unit);
        const hit = (await this.lookup(scope, [{ unit, prints: print }], run.row.id)).get(unit.id);
        if (hit) {
          run.apply(step.id, unit.id, hit);
          reused++;
        } else {
          await this.runUnit(run, step, unit, print, scope, model);
          ran++;
        }
        await progress.advance();
      }
    } else {
      const entries = units.map((unit) => ({ unit, prints: fingerprint(unit) }));
      const hits = await this.lookup(scope, entries, run.row.id);
      for (const [unitId, hit] of hits) run.apply(step.id, unitId, hit);
      reused = hits.size;
      await progress.advance(hits.size);
      const misses = entries.filter((entry) => !hits.has(entry.unit.id));
      lanes = Math.max(1, Math.min(AI_JOBS_UNIT_CONCURRENCY, misses.length));
      await runPool(misses, AI_JOBS_UNIT_CONCURRENCY, run.signal, async (entry) => {
        await this.runUnit(run, step, entry.unit, entry.prints, scope, model);
        ran++;
        await progress.advance();
      });
    }
    run.throwIfStopped();
    const durationMs = Date.now() - startedAt;

    const finished = run.results(step.id).size;
    const coverage = units.length === 0 ? 1 : finished / units.length;
    if (!step.optional) run.coverage.set(step.id, coverage);
    await progress.finish();
    await this.activity.record(run.row.id, 'info', step.id, 'step_finished', {
      units: units.length,
      reused,
      skipped: run.skipped(step.id).size,
      coverage: Math.round(coverage * 1000) / 1000,
    });
    if (!step.optional && coverage < AI_JOBS_MIN_COVERAGE) {
      throw new AiStepError(
        step.id,
        new AiJobFailure('low-coverage', `Step ${step.id} finished ${finished} of ${units.length} units`, run.leftOutCause(step.id)),
      );
    }
    const use = step.slot ? run.models[step.slot] : undefined;
    if (use && ran > 0) {
      run.timings.push({
        feature: run.feature.id,
        step: step.id,
        connectionId: use.connectionId,
        model: use.model,
        effort: use.effort ?? null,
        units: ran,
        lanes,
        durationMs,
        jobId: run.row.id,
      });
    }
  }

  /**
   * Fork: the cached units among these. A unit that finished is found under the slot's own model; one
   * left out only under the whole list of models it was tried on.
   */
  private async lookup(
    scope: CacheScope,
    entries: ReadonlyArray<{ unit: AiUnit; prints: UnitPrints }>,
    jobId: string,
  ): Promise<Map<string, CachedUnit>> {
    const hits = await this.steps.lookup(
      scope,
      entries.map((entry) => ({ unit: entry.unit.id, fingerprint: entry.prints.ok })),
      jobId,
    );
    if (entries.every((entry) => entry.prints.skipped === entry.prints.ok)) return hits;
    for (const [unit, hit] of hits) if (hit.outcome === 'skipped') hits.delete(unit);
    const rest = entries.filter((entry) => !hits.has(entry.unit.id));
    if (rest.length === 0) return hits;
    const skipped = await this.steps.lookup(
      scope,
      rest.map((entry) => ({ unit: entry.unit.id, fingerprint: entry.prints.skipped })),
      jobId,
    );
    for (const [unit, hit] of skipped) if (hit.outcome === 'skipped') hits.set(unit, hit);
    return hits;
  }

  private async runUnit(run: JobRun, step: AiStep, unit: AiUnit, prints: UnitPrints, scope: CacheScope, model: string | null): Promise<void> {
    const usage: UnitUsage = { tokens: 0, costMicros: null, model, sent: false, from: 0, answered: 0 };
    const context: AiStepContext = {
      ...run.context(),
      step: step.id,
      model,
      complete: (request) => this.request(run, step, request, usage),
    };
    let value: CachedUnit;
    for (;;) {
      usage.answered = usage.from;
      try {
        value = { outcome: 'ok', result: await step.run(context, unit) };
        break;
      } catch (error) {
        const reason = skipReasonOf(error);
        if (!reason || run.signal.aborted) throw error;
        // Fork: an answer the step could not use runs the unit again from the slot's next model.
        if (usage.chain && usage.answered + 1 < chainSize(usage.chain)) {
          usage.from = usage.answered + 1;
          continue;
        }
        value = { outcome: 'skipped', reason };
        run.heard(step.id, aiProviderMessage(error));
        await this.activity.record(run.row.id, 'warn', step.id, 'unit_skipped', { unit: unit.id, reason });
        break;
      }
    }
    await this.steps.save(scope, {
      unit: unit.id,
      fingerprint: value.outcome === 'ok' ? prints.ok : prints.skipped,
      generation: run.row.generation,
      value,
      model: usage.model,
      tokens: usage.tokens,
      costMicros: usage.costMicros,
      jobId: run.row.id,
    });
    run.apply(step.id, unit.id, value);
    if (step.slot) await run.finished.add();
  }

  private async request(run: JobRun, step: AiStep, request: AiStepRequest, usage: UnitUsage): Promise<AiResult> {
    if (!step.slot) throw new Error(`Step ${step.id} runs code only and cannot send requests`);
    await run.ensureStillRunning();
    if (run.overCap()) throw new AiJobPause('over-estimate');
    let result: AiResult;
    // Fork: one order of the slot's models for the whole unit, so a model moved last mid-unit does not shift it.
    usage.chain ??= run.use(step.slot);
    const use = startingAt(usage.chain, usage.from);
    try {
      result = await this.ports.client.complete({
        ...request,
        feature: run.feature.id,
        slot: step.slot,
        jobId: run.row.id,
        signal: run.signal,
        beforeSend: () => this.beforeSend(run, usage),
        use,
      });
    } catch (error) {
      const spent = aiErrorSpent(error);
      if (spent) await this.count(run, usage, spent);
      usage.answered = usage.from + (use?.backups?.length ?? 0);
      if (aiErrorCutShort(error) && run.cutShort() >= AI_JOBS_CUT_SHORT_LIMIT) {
        throw new AiJobFailure('cut-short', `The model's replies were cut short ${AI_JOBS_CUT_SHORT_LIMIT} times`);
      }
      throw error;
    }
    usage.model = result.model || usage.model;
    usage.answered = usage.from + (result.fellThrough?.length ?? 0);
    await this.count(run, usage, result.usage);
    for (const model of run.missed(step.slot, result.fellThrough ?? [])) {
      await this.activity.record(run.row.id, 'warn', step.id, 'model_tried_last', { slot: step.slot, model });
    }
    if (result.finish === 'refused' || result.finish === 'filtered') throw new AiUnitSkipped(result.finish);
    return result;
  }

  /**
   * Outside the allowed hours a unit that has sent nothing yet is left for the next ones. One already
   * under way sends the rest, so a unit of many requests gets done however short the hours are.
   */
  private async beforeSend(run: JobRun, usage: UnitUsage): Promise<void> {
    if (!usage.sent && dailyHoursOpenAt(await this.allowedHours(run))) throw new AiOutsideHours();
    usage.sent = true;
  }

  private async allowedHours(run: JobRun): Promise<AiDailyHours | null> {
    const now = Date.now();
    if (!run.hours || now - run.hours.readAt >= AI_JOBS_STATE_CHECK_MS) {
      const { allowedHours } = await this.ports.settings.get(run.feature.id);
      run.hours = { readAt: now, value: allowedHours };
    }
    return run.hours.value;
  }

  /** Adds what a request was billed to the unit, the job and the over-estimate cap. */
  private async count(run: JobRun, usage: UnitUsage, spent: AiUsage): Promise<void> {
    const tokens = spent.input + spent.output + (spent.reasoning ?? 0);
    const costMicros = spent.cost == null ? null : Math.round(spent.cost * 1_000_000);
    usage.tokens += tokens;
    if (costMicros != null) usage.costMicros = (usage.costMicros ?? 0) + costMicros;
    run.spend(costMicros);
    await this.jobs.addUsage(run.row.id, tokens, costMicros);
  }

  private async assemble(run: JobRun): Promise<AiArtifactValues> {
    const format = run.feature.formats[run.feature.formats.length - 1]!;
    const coverage = Math.min(1, ...run.coverage.values());
    const artifact = await run.feature.assemble({ ...run.context(), coverage, format });
    run.throwIfStopped();
    return {
      feature: run.feature.id,
      subjectKey: run.row.subjectKey,
      format,
      pipeline: run.feature.pipeline,
      generation: run.row.generation,
      ...artifactPayload(artifact),
      coverage,
      models: run.models,
      costMicros: run.costMicros,
    };
  }
}

/** The units of model steps a run finishes itself, answered or left out, rather than reuses from the cache. */
class FinishedUnits {
  private count = 0;

  constructor(
    private readonly row: AiJobRow,
    private readonly owner: string,
    private readonly jobs: AiJobRepository,
  ) {}

  get any(): boolean {
    return this.count > 0;
  }

  /** The first one shows the job is moving again, so its stalled-run count starts over. */
  async add(): Promise<void> {
    this.count++;
    if (this.count === 1 && this.row.stalledRuns > 0) await this.jobs.clearStalledRuns(this.row.id, this.owner);
  }
}

/** One run's in-memory state: the results so far, spending, and whether it still owns the job. */
class JobRun {
  readonly coverage = new Map<string, number>();
  readonly timings: AiStepTiming[] = [];
  private readonly ok = new Map<string, Map<string, unknown>>();
  private readonly left = new Map<string, Map<string, AiJobSkipReason>>();
  /** Fork: the latest words a provider or model gave for a unit left out, by step. */
  private readonly words = new Map<string, string>();
  private lastStateCheck = 0;
  private cutShortReplies = 0;
  /** Fork: how often each slot's model failed before a backup answered, this run. */
  private readonly misses = new Map<string, number>();
  /** The feature's allowed hours as last read. */
  hours: { readAt: number; value: AiDailyHours | null } | null = null;
  costMicros: number | null;

  constructor(
    readonly row: AiJobRow,
    readonly owner: string,
    readonly feature: AiFeature,
    readonly subject: AiSubject,
    readonly models: AiJobModels,
    private readonly controller: AbortController,
    private readonly jobs: AiJobRepository,
    public overEstimateFactor: number,
    readonly finished: FinishedUnits,
  ) {
    this.costMicros = row.costMicros;
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  context(): AiRunContext {
    const info: AiJobInfo = {
      id: this.row.id,
      feature: this.row.feature,
      kind: this.row.kind as AiJobInfo['kind'],
      subjectKey: this.row.subjectKey,
      subjectRef: this.row.subjectRef,
      generation: this.row.generation,
      models: this.models,
    };
    return {
      job: info,
      subject: this.subject,
      results: (stepId) => this.results(stepId),
      skipped: (stepId) => this.skipped(stepId),
      signal: this.signal,
    };
  }

  results(stepId: string): ReadonlyMap<string, unknown> {
    return this.ok.get(stepId) ?? new Map();
  }

  skipped(stepId: string): ReadonlyMap<string, AiJobSkipReason> {
    return this.left.get(stepId) ?? new Map();
  }

  apply(stepId: string, unitId: string, value: CachedUnit): void {
    if (value.outcome === 'ok') {
      if (!this.ok.has(stepId)) this.ok.set(stepId, new Map());
      this.ok.get(stepId)!.set(unitId, value.result);
    } else {
      if (!this.left.has(stepId)) this.left.set(stepId, new Map());
      this.left.get(stepId)!.set(unitId, value.reason);
    }
  }

  heard(stepId: string, message: string | null): void {
    if (message) this.words.set(stepId, message);
  }

  /** Fork: why most of a step's units were left out, the first such reason on a tie. */
  leftOutCause(stepId: string): { skip: AiJobSkipReason; providerMessage?: string } | undefined {
    const counts = new Map<AiJobSkipReason, number>();
    for (const reason of this.skipped(stepId).values()) counts.set(reason, (counts.get(reason) ?? 0) + 1);
    let skip: AiJobSkipReason | undefined;
    for (const [reason, count] of counts) if (skip === undefined || count > counts.get(skip)!) skip = reason;
    if (skip === undefined) return undefined;
    const providerMessage = this.words.get(stepId);
    return { skip, ...(providerMessage ? { providerMessage } : {}) };
  }

  /** Fork: the slot's models for the next unit, with any that failed too often this run moved last. */
  use(slot: AiSlot): AiJobSlotModel | undefined {
    const recorded = this.models[slot];
    if (!recorded?.backups?.length) return recorded;
    const chain: AiJobSlotModel[] = [
      { connectionId: recorded.connectionId, model: recorded.model, ...(recorded.effort ? { effort: recorded.effort } : {}) },
      ...recorded.backups,
    ];
    const last = (entry: AiJobSlotModel) => (this.misses.get(`${slot}\u0000${entry.model}`) ?? 0) >= AI_JOBS_FALLBACK_DEMOTE_AFTER;
    const [first, ...rest] = [...chain.filter((entry) => !last(entry)), ...chain.filter(last)];
    return {
      connectionId: first!.connectionId,
      model: first!.model,
      ...(first!.effort ? { effort: first!.effort } : {}),
      backups: rest.map(({ connectionId, model }) => ({ connectionId, model })),
    };
  }

  /** Fork: counts the models that failed before a backup answered; returns those just moved last. */
  missed(slot: AiSlot, models: readonly string[]): string[] {
    const moved: string[] = [];
    for (const model of models) {
      const key = `${slot}\u0000${model}`;
      const count = (this.misses.get(key) ?? 0) + 1;
      this.misses.set(key, count);
      if (count === AI_JOBS_FALLBACK_DEMOTE_AFTER) moved.push(model);
    }
    return moved;
  }

  /** Fork: counts a reply cut short even with more room, and returns how many this run has had. */
  cutShort(): number {
    return ++this.cutShortReplies;
  }

  spend(costMicros: number | null): void {
    if (costMicros != null) this.costMicros = (this.costMicros ?? 0) + costMicros;
  }

  /** Spent past the cap: the factor times the estimate, raised once more for each Continue. A factor of 0 has no cap. */
  overCap(): boolean {
    const estimate = this.row.estimate?.cost;
    if (this.overEstimateFactor <= 0 || estimate == null || estimate <= 0 || this.costMicros == null) return false;
    const cap = estimate * 1_000_000 * this.overEstimateFactor * (this.row.capRaises + 1);
    return this.costMicros >= cap;
  }

  throwIfStopped(): void {
    if (this.signal.aborted) throw new AiRunStopped();
  }

  /** Before a request: a cancel from any server ends the job at its next request. */
  async ensureStillRunning(): Promise<void> {
    this.throwIfStopped();
    const now = Date.now();
    if (now - this.lastStateCheck < AI_JOBS_STATE_CHECK_MS) return;
    this.lastStateCheck = now;
    if (!(await this.jobs.isRunningFor(this.row.id, this.owner))) {
      this.controller.abort();
      throw new AiRunStopped();
    }
  }

  progress(step: string, total: number) {
    let done = 0;
    let savedAt = 0;
    const save = async (force: boolean) => {
      const now = Date.now();
      if (!force && now - savedAt < PROGRESS_EVERY_MS) return;
      savedAt = now;
      await this.jobs.setProgress(this.row.id, this.owner, { phase: step, done, total });
    };
    return {
      start: () => save(true),
      advance: async (by = 1) => {
        done += by;
        await save(false);
      },
      finish: () => save(true),
    };
  }
}

/**
 * Runs up to `limit` items at once. After the first failure no new item starts, and the ones in
 * flight finish, so what they cost is saved rather than thrown away.
 */
async function runPool<T>(items: readonly T[], limit: number, signal: AbortSignal, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const failures: unknown[] = [];
  const lane = async () => {
    while (failures.length === 0 && !signal.aborted && next < items.length) {
      const item = items[next++]!;
      try {
        await work(item);
      } catch (error) {
        failures.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  if (failures.length > 0) throw failures[0];
}

/** What one unit's requests were billed, and (fork) where in the slot's models its requests start and last answered. */
interface UnitUsage {
  tokens: number;
  costMicros: number | null;
  model: string | null;
  /** Whether any of its requests went out. */
  sent: boolean;
  chain?: AiJobSlotModel;
  from: number;
  answered: number;
}

/** Fork: how many models a slot's chain holds. */
function chainSize(chain: AiJobSlotModel): number {
  return 1 + (chain.backups?.length ?? 0);
}

/** Fork: the chain from its `from`th model on; that model leads and keeps the effort only if it is the slot's own. */
function startingAt(chain: AiJobSlotModel | undefined, from: number): AiJobSlotModel | undefined {
  if (!chain?.backups?.length || from === 0) return chain;
  const all: AiJobSlotModel[] = [chain, ...chain.backups];
  const [first, ...rest] = all.slice(Math.min(from, all.length - 1));
  return { connectionId: first!.connectionId, model: first!.model, backups: rest.map(({ connectionId, model }) => ({ connectionId, model })) };
}

/** Fork: a unit's cache keys: `ok` names the slot's model, `skipped` every model in the order tried. */
interface UnitPrints {
  ok: string;
  skipped: string;
}

/** Fork: the slot's model and backups as one key, or null when it has no backups. */
function chainKey(use: AiJobSlotModel | undefined): string | null {
  if (!use?.backups?.length) return null;
  return [use, ...use.backups].map((entry) => `${entry.connectionId}:${entry.model}`).join('|');
}

function validateUnits(step: AiStep, units: readonly AiUnit[]): void {
  const ids = new Set<string>();
  for (const unit of units) {
    if (unit.id.length === 0 || unit.id.length > 64)
      throw new AiJobFailure('error', `Step ${step.id} produced a unit id of ${unit.id.length} characters`);
    if (ids.has(unit.id)) throw new AiJobFailure('error', `Step ${step.id} produced unit ${unit.id} twice`);
    ids.add(unit.id);
  }
}

function skipReasonOf(error: unknown): AiJobSkipReason | null {
  if (error instanceof AiUnitSkipped) return error.reason;
  const code = aiErrorCode(error);
  return code === 'invalid-json' || code === 'too-long' ? code : null;
}

function modelSummary(models: AiJobModels): Record<string, string | number | null> {
  return Object.fromEntries(Object.entries(models).map(([slot, value]) => [slot, value?.model ?? null]));
}

/**
 * What a run that threw ends as. A `provider-down` from the job's own requests, rather than from the
 * check before them, after no model step finished a unit is a stalled run: the provider may pass its
 * connection test yet fail this job's work, so enough of them in a row fail the job instead of letting
 * it pause and resume without end.
 */
function outcomeOf(error: unknown, signal: AbortSignal, progress: { finishedAny: boolean; stalledRuns: number }): AiRunOutcome {
  const step = error instanceof AiStepError ? error.step : null;
  const cause = error instanceof AiStepError ? error.cause : error;
  if (cause instanceof AiRunStopped) return { kind: 'stopped' };
  if (cause instanceof AiOutsideHours) return { kind: 'outside-hours' };
  if (cause instanceof AiJobPause) return { kind: 'paused', reason: cause.reason, detail: cause.message };
  if (cause instanceof AiJobFailure) {
    return {
      kind: 'failed',
      reason: cause.reason,
      detail: cause.message,
      step,
      ...(cause.cause ? { cause: cause.cause.skip } : {}),
      ...(cause.cause?.providerMessage ? { providerMessage: cause.cause.providerMessage } : {}),
    };
  }
  const code = aiErrorCode(cause);
  if (code === 'cancelled' || (signal.aborted && code !== null)) return { kind: 'stopped' };
  if (code === 'provider-down' && !progress.finishedAny) {
    const stalledRuns = progress.stalledRuns + 1;
    if (stalledRuns >= AI_JOBS_PROVIDER_DOWN_GIVE_UP_RUNS) {
      return { kind: 'failed', reason: 'provider-down', detail: `The provider failed this job's requests on ${stalledRuns} runs in a row`, step };
    }
    return { kind: 'paused', reason: 'provider-down', detail: cause instanceof Error ? cause.message : null, stalled: true };
  }
  if (code && PAUSE_CODES.has(code))
    return { kind: 'paused', reason: code as AiJobPauseReason, detail: cause instanceof Error ? cause.message : null };
  if (signal.aborted) return { kind: 'stopped' };
  const providerMessage = aiProviderMessage(cause);
  return {
    kind: 'failed',
    reason: 'error',
    detail: cause instanceof Error ? cause.message : String(cause),
    step,
    ...(providerMessage ? { providerMessage } : {}),
  };
}

function overEstimateFactorOf(settings: AiFeatureSettings): number {
  return settings.overEstimateFactor ?? AI_JOBS_OVER_ESTIMATE_FACTOR;
}
