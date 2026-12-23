import { Permission, STORY_GUIDE_FEATURE } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { JobChangesService } from '../jobs/job-changes.service';
import { JobSourceRegistry } from '../jobs/job-source.registry';
import { AiJobChanges } from './ai-job-changes.service';
import type { AiRunningJob } from './ai-feature';
import type { AiJobFailureDetails } from './ai-job-event.repository';
import type { AiJobPageRow } from './ai-job.repository';
import type { AiFeatureSettings, AiJobModelUse, AiQuotaHold } from './ai-jobs.ports';
import { StoryGuideJobSource } from './story-guide-job-source';
import { hoursAround } from './testing/allowed-hours';

const JOB_ID = '3f2a7c1e-0b5d-4e8a-9c3f-1d2e3f4a5b6c';

function user(id: number, permissions: Permission[] = []): RequestUser {
  return { id, active: true, isSuperuser: false, permissions } as unknown as RequestUser;
}

const builder = user(4, [Permission.LibraryGenerateStoryGuide]);
const manager = user(2, [Permission.ManageAppSettings]);

function page(change: Partial<AiJobPageRow> = {}): AiJobPageRow {
  return {
    id: JOB_ID,
    feature: STORY_GUIDE_FEATURE,
    kind: 'build',
    subjectRef: { bookId: 7, fileId: 70 },
    status: 'queued',
    phase: null,
    done: 0,
    total: 0,
    reason: null,
    models: null,
    requestedBy: builder.id,
    costMicros: 2_500_000,
    createdAt: new Date('2026-11-15T10:00:00.000Z'),
    startedAt: null,
    pausedAt: null,
    finishedAt: null,
    dismissedAt: null,
    requesterName: 'Sam Whitfield',
    rank: 3,
    key: { prefix: [1, 3], suffix: [1_763_200_800_000_000], id: JOB_ID },
    ...change,
  };
}

function makeSource() {
  const registry = new JobSourceRegistry();
  const changes = new JobChangesService();
  const aiChanges = new AiJobChanges();
  const overall = vi.fn<(job: AiRunningJob) => Promise<number | null>>(() => Promise.resolve(null));
  const features = {
    get: vi.fn((id: string) => (id === STORY_GUIDE_FEATURE ? { id, permission: Permission.LibraryGenerateStoryGuide, overall } : null)),
  };
  const jobs = {
    pageForJobs: vi.fn((): Promise<AiJobPageRow[]> => Promise.resolve([])),
    countForJobs: vi.fn(() => Promise.resolve({ queue: 3, failed: 1, history: 0, running: 1, queued: 1, paused: 1 })),
  };
  const queue = {
    describe: vi.fn(() => Promise.resolve(new Map([[JOB_ID, { label: 'Dune', byline: 'Frank Herbert', url: '/books/7', image: null }]]))),
    allowedActions: vi.fn(() => ['cancel', 'prioritize']),
    act: vi.fn((_user: RequestUser, _action: string, ids: string[]) =>
      Promise.resolve({ results: ids.map((id) => ({ id, outcome: 'done', status: 'cancelled', reason: null })) }),
    ),
  };
  const events = {
    latestFailureDetails: vi.fn<(ids: readonly string[]) => Promise<Map<string, AiJobFailureDetails>>>(() => Promise.resolve(new Map())),
  };
  const quota = vi.fn<(feature: string, models: unknown) => Promise<AiQuotaHold | null>>(() => Promise.resolve(null));
  const byModel = vi.fn<(ids: readonly string[]) => Promise<Map<string, AiJobModelUse[]>>>(() => Promise.resolve(new Map()));
  const settings: AiFeatureSettings = { enabled: true, buildsAtOnce: 1, allowedHours: null };
  const ports = { health: { quota }, usage: { byModel }, settings: { get: vi.fn(() => Promise.resolve(settings)) } };
  const source = new StoryGuideJobSource(
    registry,
    changes,
    aiChanges,
    features as never,
    jobs as never,
    events as never,
    queue as never,
    ports as never,
  );
  source.onModuleInit();
  return { source, registry, changes, aiChanges, jobs, events, queue, quota, overall, byModel, settings };
}

const viewerOf = (who: RequestUser, all = false) => ({ user: who, access: { own: true, all } });

describe('StoryGuideJobSource', () => {
  it('registers itself as the story-guide type', () => {
    const { source, registry } = makeSource();
    expect(registry.get('story-guide')).toBe(source);
  });

  it("lets builders see their own guides and managers everyone's", () => {
    const { source } = makeSource();
    expect(source.access(builder)).toEqual({ own: true, all: false });
    expect(source.access(manager)).toEqual({ own: false, all: true });
    expect(source.access(user(9))).toEqual({ own: false, all: false });
  });

  it('maps a queued build with its place in the lane, no total until planned, and cost only for managers', async () => {
    const { source, jobs } = makeSource();
    jobs.pageForJobs.mockResolvedValue([page()]);
    const query = { view: 'queue' as const, owner: { id: 4, ownerless: false }, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };
    const [row] = await source.list(query, viewerOf(builder));
    expect(jobs.pageForJobs).toHaveBeenCalledWith({ feature: STORY_GUIDE_FEATURE, ...query });
    expect(row).toMatchObject({ nativeId: JOB_ID, key: page().key, item: { status: 'queued', position: 3, total: null, cost: null, kind: 'build' } });
    const [managed] = await source.list(query, viewerOf(manager, true));
    expect(managed?.item.cost).toBe(2.5);
  });

  it('says when queued builds may start again, only outside their allowed hours', async () => {
    const { source, jobs, settings } = makeSource();
    const running = page({ id: 'a1b2c3d4-0000-4000-8000-000000000000', status: 'running', rank: 0 });
    jobs.pageForJobs.mockResolvedValue([page(), running]);
    const query = { view: 'queue' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };
    const extras = async () => (await source.list(query, viewerOf(builder))).map((row) => row.item.extra);

    expect(await extras()).toEqual([null, null]);
    settings.allowedHours = hoursAround(-60, 60);
    expect(await extras()).toEqual([null, null]);
    settings.allowedHours = hoursAround(60, 120);
    const [waiting, other] = await extras();
    expect(new Date(waiting!.startsAt!).getTime()).toBeGreaterThan(Date.now());
    expect(other).toBeNull();
  });

  it('gives no position to a running build and keeps its counted total', async () => {
    const { source, jobs } = makeSource();
    jobs.pageForJobs.mockResolvedValue([page({ status: 'running', rank: 0, done: 4, total: 10, startedAt: new Date('2026-11-15T10:05:00.000Z') })]);
    const [row] = await source.list(
      { view: 'queue', owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 },
      viewerOf(manager, true),
    );
    expect(row?.item).toMatchObject({ status: 'running', position: null, done: 4, total: 10, startedAt: '2026-11-15T10:05:00.000Z' });
  });

  it('gives a running build its overall progress as a percent, and none to other builds', async () => {
    const { source, jobs, overall } = makeSource();
    const running = page({ status: 'running', rank: 0, phase: 'names', done: 4, total: 10, models: { fast: { connectionId: 1, model: 'm' } } });
    const queued = page({ id: 'a1b2c3d4-0000-4000-8000-000000000000' });
    jobs.pageForJobs.mockResolvedValue([running, queued]);
    overall.mockResolvedValue(0.1234);
    const query = { view: 'queue' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };
    const rows = await source.list(query, viewerOf(manager, true));
    expect(rows.map((row) => row.item.percent)).toEqual([12.3, null]);
    expect(overall).toHaveBeenCalledTimes(1);
    expect(overall).toHaveBeenCalledWith({
      kind: 'build',
      subjectRef: { bookId: 7, fileId: 70 },
      models: { fast: { connectionId: 1, model: 'm' } },
      phase: 'names',
      done: 4,
      total: 10,
    });

    overall.mockRejectedValue(new Error('text gone'));
    expect((await source.list(query, viewerOf(manager, true))).map((row) => row.item.percent)).toEqual([null, null]);
  });

  it("shows a failed build's provider refusal to managers only", async () => {
    const { source, jobs, events } = makeSource();
    const failed = page({ status: 'failed', reason: 'error', rank: 0 });
    const running = page({ id: 'a1b2c3d4-0000-4000-8000-000000000000', status: 'running', rank: 0 });
    jobs.pageForJobs.mockResolvedValue([failed, running]);
    events.latestFailureDetails.mockImplementation((ids) =>
      Promise.resolve(new Map(ids.filter((id) => id === JOB_ID).map((id) => [id, { providerMessage: 'Rate limit exceeded' }]))),
    );
    const query = { view: 'failed' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };

    const managed = await source.list(query, viewerOf(manager, true));
    expect(events.latestFailureDetails).toHaveBeenCalledWith([JOB_ID]);
    expect(managed.map((row) => row.item.extra)).toEqual([{ providerMessage: 'Rate limit exceeded' }, null]);

    events.latestFailureDetails.mockClear();
    const own = await source.list({ ...query, owner: { id: 4, ownerless: false } }, viewerOf(builder));
    expect(events.latestFailureDetails).toHaveBeenCalledWith([]);
    expect(own.map((row) => row.item.extra)).toEqual([null, null]);
  });

  it("says why a low-coverage build left most of a step out, with the model's words", async () => {
    const { source, jobs, events } = makeSource();
    jobs.pageForJobs.mockResolvedValue([page({ status: 'failed', reason: 'low-coverage', rank: 0 })]);
    events.latestFailureDetails.mockResolvedValue(new Map([[JOB_ID, { cause: 'invalid-json', providerMessage: "I can't help with that." }]]));
    const query = { view: 'failed' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };
    const rows = await source.list(query, viewerOf(manager, true));
    expect(rows[0].item.extra).toEqual({ providerMessage: "I can't help with that.", cause: 'invalid-json' });
  });

  it('shows managers each model a finished build sent to, marking backups, and skips running and queued builds', async () => {
    const { source, jobs, byModel } = makeSource();
    const withBackups = page({
      status: 'completed',
      rank: 0,
      models: { fast: { connectionId: 1, model: 'cheap', backups: [{ connectionId: 1, model: 'pricey' }] } },
    });
    const plain = page({
      id: 'a1b2c3d4-0000-4000-8000-000000000000',
      status: 'failed',
      rank: 0,
      models: { fast: { connectionId: 1, model: 'cheap' } },
    });
    const running = page({ id: 'b1b2c3d4-0000-4000-8000-000000000000', status: 'running', rank: 0, models: withBackups.models });
    const queued = page({ id: 'c1b2c3d4-0000-4000-8000-000000000000', status: 'queued', rank: 1, models: withBackups.models });
    jobs.pageForJobs.mockResolvedValue([withBackups, plain, running, queued]);
    byModel.mockResolvedValue(
      new Map([
        [
          JOB_ID,
          [
            { model: 'cheap', tries: 10, failed: 3, costMicros: 20_000 },
            { model: 'pricey', tries: 3, failed: 0, costMicros: null },
          ],
        ],
        [plain.id, [{ model: 'cheap', tries: 4, failed: 0, costMicros: 1000 }]],
      ]),
    );
    const query = { view: 'history' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };

    const rows = await source.list(query, viewerOf(manager, true));
    expect(byModel).toHaveBeenCalledWith([JOB_ID, plain.id]);
    expect(rows.map((row) => row.item.extra)).toEqual([
      {
        models: [
          { model: 'cheap', tries: 10, failed: 3, cost: 0.02 },
          { model: 'pricey', tries: 3, failed: 0, cost: null, backup: true },
        ],
      },
      { models: [{ model: 'cheap', tries: 4, failed: 0, cost: 0.001 }] },
      null,
      null,
    ]);

    byModel.mockClear();
    const own = await source.list({ ...query, owner: { id: 4, ownerless: false } }, viewerOf(builder));
    expect(byModel).not.toHaveBeenCalled();
    expect(own.map((row) => row.item.extra)).toEqual([null, null, null, null]);
  });

  it('says when a build waiting on a quota tries again, looking each set of models up once', async () => {
    const { source, jobs, quota } = makeSource();
    const models = { fast: { connectionId: 1, model: 'f' } };
    const first = page({ status: 'paused', reason: 'quota', models, rank: 0 });
    const second = page({ id: 'a1b2c3d4-0000-4000-8000-000000000000', status: 'paused', reason: 'quota', models, rank: 0 });
    const other = page({ id: 'b1b2c3d4-0000-4000-8000-000000000000', status: 'paused', reason: 'provider-down', models, rank: 0 });
    jobs.pageForJobs.mockResolvedValue([first, second, other]);
    quota.mockResolvedValue({ until: new Date('2026-12-01T18:00:00Z'), known: true, since: new Date('2026-12-01T13:00:00Z') });
    const query = { view: 'queue' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };

    const rows = await source.list(query, viewerOf(builder));
    expect(rows.map((row) => row.item.reason)).toEqual(['quota', 'quota', 'provider-down']);
    expect(rows.map((row) => row.item.extra)).toEqual([
      { quota: { until: '2026-12-01T18:00:00.000Z', known: true } },
      { quota: { until: '2026-12-01T18:00:00.000Z', known: true } },
      null,
    ]);
    expect(quota).toHaveBeenCalledTimes(1);
  });

  it('marks a quota with no time once its wait is over, and on a build that gave up', async () => {
    const { source, jobs, quota } = makeSource();
    const paused = page({ status: 'paused', reason: 'quota', rank: 0 });
    const failed = page({ id: 'a1b2c3d4-0000-4000-8000-000000000000', status: 'failed', reason: 'quota', rank: 0 });
    jobs.pageForJobs.mockResolvedValue([paused, failed]);
    const query = { view: 'queue' as const, owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 };
    const rows = await source.list(query, viewerOf(builder));
    expect(rows.map((row) => row.item.extra)).toEqual([{ quota: {} }, { quota: {} }]);
    expect(quota).toHaveBeenCalledWith(STORY_GUIDE_FEATURE, {});
  });

  it('has nothing waiting on a person', async () => {
    const { source, jobs } = makeSource();
    expect(
      await source.list({ view: 'needs-you', owner: null, cutoffAt: new Date(0), after: null, typeIndex: 0, limit: 51 }, viewerOf(manager, true)),
    ).toEqual([]);
    expect(jobs.pageForJobs).not.toHaveBeenCalled();
    expect((await source.counts({ owner: null, cutoffAt: new Date(0) })).needsYou).toBe(0);
  });

  it("names subjects and decides actions with the AI area's own rules", async () => {
    const { source, queue } = makeSource();
    const row = { nativeId: JOB_ID, key: page().key, job: page(), item: {} as never };
    const subjects = await source.describe([row], viewerOf(builder));
    expect(subjects.get(JOB_ID)?.label).toBe('Dune');
    expect(source.actions(row, viewerOf(builder), 5)).toEqual({ actions: ['cancel', 'prioritize'], note: null });
    expect(queue.allowedActions).toHaveBeenCalledWith(row.job, builder, 5);
  });

  it('acts through the AI area limited to story guides, refusing actions it does not have and not finding ids that are not jobs', async () => {
    const { source, queue } = makeSource();
    expect(await source.act('cancel', [JOB_ID, 'nope'], viewerOf(builder))).toEqual([
      { id: JOB_ID, outcome: 'done', status: 'cancelled' },
      { id: 'nope', outcome: 'not-found', status: null },
    ]);
    expect(queue.act).toHaveBeenCalledWith(builder, 'cancel', [JOB_ID], STORY_GUIDE_FEATURE);
    queue.act.mockClear();
    expect(await source.act('move-to-top', [JOB_ID], viewerOf(builder))).toEqual([{ id: JOB_ID, outcome: 'refused', status: null }]);
    expect(queue.act).not.toHaveBeenCalled();
  });

  it("passes the AI feed's story-guide changes to the Jobs area and ignores other features", () => {
    const { source, changes, aiChanges } = makeSource();
    const heard = vi.fn();
    changes.listen(heard);
    aiChanges.changed({ id: JOB_ID, feature: STORY_GUIDE_FEATURE, subjectRef: {}, requestedBy: 4, kind: 'state' });
    aiChanges.changed({ id: JOB_ID, feature: STORY_GUIDE_FEATURE, subjectRef: {}, requestedBy: null, kind: 'progress' });
    aiChanges.changed({ id: JOB_ID, feature: 'other', subjectRef: {}, requestedBy: 4, kind: 'state' });
    expect(heard.mock.calls).toEqual([[{ type: 'story-guide', ownerId: 4, state: true }], [{ type: 'story-guide', ownerId: null, state: false }]]);
    source.onModuleDestroy();
    aiChanges.changed({ id: JOB_ID, feature: STORY_GUIDE_FEATURE, subjectRef: {}, requestedBy: 4, kind: 'state' });
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
