import { Test } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';

import type { RequestUser } from '../../common/types/request-user';
import { StoryGuidesService } from '../story-guides/story-guides.service';
import { StoryGuideReportRepository, type ReportRunRow, type ReportUsageRow } from './story-guide-report.repository';
import { StoryGuideReportService, roleOf } from './story-guide-report.service';

const user = { id: 5 } as RequestUser;
const builtAt = new Date('2026-12-07T12:00:00Z');

function run(overrides: Partial<ReportRunRow> = {}): ReportRunRow {
  return {
    id: 'job-2',
    kind: 'build',
    status: 'completed',
    models: {
      fast: {
        connectionId: 1,
        model: 'cheap',
        backups: [
          { connectionId: 1, model: 'steady' },
          { connectionId: 1, model: 'pricey' },
        ],
      },
      careful: { connectionId: 1, model: 'smart' },
    },
    costMicros: 1_500_000,
    startedAt: new Date('2026-12-07T11:00:00Z'),
    finishedAt: builtAt,
    ...overrides,
  };
}

function usage(overrides: Partial<ReportUsageRow>): ReportUsageRow {
  return { jobId: 'job-2', slot: 'fast', model: 'cheap', tries: 1, failed: 0, inputTokens: 100, outputTokens: 10, costMicros: 1000, ...overrides };
}

async function setup(artifact: Record<string, unknown> | null = { generation: 3, builtAt, origin: null }) {
  const guides = { place: vi.fn().mockResolvedValue(artifact ? { key: 'text-key', artifact } : null) };
  const repository = { runs: vi.fn().mockResolvedValue([]), usage: vi.fn().mockResolvedValue([]) };
  const moduleRef = await Test.createTestingModule({
    providers: [
      StoryGuideReportService,
      { provide: StoryGuidesService, useValue: guides },
      { provide: StoryGuideReportRepository, useValue: repository },
    ],
  }).compile();
  return { service: moduleRef.get(StoryGuideReportService), guides, repository };
}

describe('StoryGuideReportService', () => {
  it('totals each model over every run of the guide, slot by slot with the main model first', async () => {
    const { service, guides, repository } = await setup();
    const earlier = run({ id: 'job-1', status: 'failed', costMicros: 900_000, models: { fast: { connectionId: 1, model: 'old' } } });
    repository.runs.mockResolvedValue([earlier, run()]);
    repository.usage.mockResolvedValue([
      usage({ jobId: 'job-1', model: 'old', tries: 5, failed: 2, costMicros: 900_000 }),
      usage({ jobId: 'job-2', slot: 'careful', model: 'smart', tries: 4, costMicros: 1_000_000 }),
      usage({ jobId: 'job-2', model: 'steady', tries: 2, failed: 1, costMicros: null }),
      usage({ jobId: 'job-2', model: 'cheap', tries: 10, failed: 3, costMicros: 500_000 }),
      usage({ jobId: 'job-1', model: 'cheap', tries: 1, costMicros: 0 }),
    ]);

    const { report } = await service.report(7, 70, user);

    expect(guides.place).toHaveBeenCalledWith(7, 70, user);
    expect(repository.runs).toHaveBeenCalledWith('text-key', 3, builtAt);
    expect(repository.usage).toHaveBeenCalledWith(['job-1', 'job-2']);
    expect(report?.models.map((model) => [model.slot, model.model, model.role, model.tries, model.failed, model.cost])).toEqual([
      ['fast', 'old', 'main', 5, 2, 0.9],
      ['fast', 'cheap', 'main', 11, 3, 0.5],
      ['fast', 'steady', 'backup-1', 2, 1, null],
      ['careful', 'smart', 'main', 4, 0, 1],
    ]);
    expect(report).toMatchObject({ builtAt: builtAt.toISOString(), tries: 22, failed: 6, cost: 2.4 });
    expect(report?.runs).toEqual([
      { kind: 'build', status: 'failed', startedAt: '2026-12-07T11:00:00.000Z', finishedAt: builtAt.toISOString(), cost: 0.9 },
      { kind: 'build', status: 'completed', startedAt: '2026-12-07T11:00:00.000Z', finishedAt: builtAt.toISOString(), cost: 1.5 },
    ]);
  });

  it('has no cost when no model had a price', async () => {
    const { service, repository } = await setup();
    repository.runs.mockResolvedValue([run({ costMicros: null })]);
    repository.usage.mockResolvedValue([usage({ costMicros: null })]);
    const { report } = await service.report(7, undefined, user);
    expect(report?.cost).toBeNull();
    expect(report?.runs[0].cost).toBeNull();
  });

  it('reports nothing for a book without a guide, or with one that came from a file', async () => {
    const none = await setup(null);
    expect(await none.service.report(7, undefined, user)).toEqual({ report: null });
    const imported = await setup({ generation: 1, builtAt, origin: { kind: 'file' } });
    expect(await imported.service.report(7, undefined, user)).toEqual({ report: null });
    expect(imported.repository.runs).not.toHaveBeenCalled();
  });

  it('passes on a refusal to open the book', async () => {
    const { service, guides } = await setup();
    guides.place.mockRejectedValue(new ForbiddenException());
    await expect(service.report(7, undefined, user)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('roleOf', () => {
  it('names a model by the newest run that lists it, and calls one no run lists earlier', () => {
    const runs = [run({ models: { fast: { connectionId: 1, model: 'pricey' } } }), run()];
    expect(roleOf('fast', 'pricey', runs)).toBe('backup-2');
    expect(roleOf('fast', 'smart', runs)).toBe('earlier');
    expect(roleOf('careful', 'smart', runs)).toBe('main');
  });
});
