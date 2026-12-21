import { beforeEach, describe, expect, it } from 'vitest';

import { SceneSkipRepository } from './scene-skip.repository';

type Db = ConstructorParameters<typeof SceneSkipRepository>[0];

/** Any query chain resolves to the next queued result. */
function fakeDb(results: unknown[]) {
  const calls: string[] = [];
  const chain: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, key: string) {
        if (key === 'then') {
          const rows = results.shift() ?? [];
          return (resolve: (value: unknown) => void) => resolve(rows);
        }
        return (...args: unknown[]) => {
          calls.push(key);
          if (key === 'values') calls.push(`rows:${(args[0] as unknown[]).length}`);
          return chain;
        };
      },
    },
  );
  return { db: chain as unknown as Db, calls };
}

describe('SceneSkipRepository', () => {
  let results: unknown[];
  let repository: SceneSkipRepository;
  let calls: string[];

  beforeEach(() => {
    results = [];
    const fake = fakeDb(results);
    calls = fake.calls;
    repository = new SceneSkipRepository(fake.db);
  });

  it('finds age groups by name, and none for no names', async () => {
    results.push([{ id: 2 }, { id: 3 }]);
    await expect(repository.ageGroupIdsNamed(['Young Adult', 'Adult'])).resolves.toEqual([2, 3]);
    await expect(repository.ageGroupIdsNamed([])).resolves.toEqual([]);
  });

  it('reads what the rule needs for each book', async () => {
    results.push({ rows: [{ book_id: '4', explicit: true, age_group_id: null, word_match: false }] }, { rows: [] });
    await expect(repository.ruleFacts([4], ['Romance', ' '])).resolves.toEqual([{ bookId: 4, explicit: true, ageGroupId: null, wordMatch: false }]);
    await expect(repository.ruleFacts([4], [])).resolves.toEqual([]);
    await expect(repository.ruleFacts([], ['Romance'])).resolves.toEqual([]);
    expect(calls.filter((call) => call === 'execute')).toHaveLength(2);
  });

  it('lists files whose scan found no scenes, for one text or all', async () => {
    const scannedAt = new Date('2026-12-21T10:00:00Z');
    results.push([{ bookId: 4, fileId: 9, scannedAt }], []);
    await expect(repository.filesWithoutScenes('k')).resolves.toEqual([{ bookId: 4, fileId: 9, scannedAt }]);
    await expect(repository.filesWithoutScenes()).resolves.toEqual([]);
  });

  it('reads book texts with their cached sizes and scan states', async () => {
    results.push({
      rows: [{ book_id: 4, file_id: 9, format: 'epub', role: 'content', text_key: 'k', words: null, page_count: '310', scan_state: 'ready' }],
    });
    await expect(repository.bookTexts([4])).resolves.toEqual([
      { bookId: 4, fileId: 9, format: 'epub', role: 'content', textKey: 'k', words: 0, pageCount: 310, scanState: 'ready' },
    ]);
    await expect(repository.bookTexts([])).resolves.toEqual([]);
  });

  it('sums the cost history of a model', async () => {
    results.push({ rows: [{ scans: 2, cost_micros: '20000', chars: '2000000' }] }, { rows: [] });
    await expect(repository.costHistory('m')).resolves.toEqual({ scans: 2, costMicros: 20_000, chars: 2_000_000 });
    await expect(repository.costHistory('m')).resolves.toEqual({ scans: 0, costMicros: 0, chars: 0 });
  });

  it('lists a page of scans with the total', async () => {
    const startedAt = '2026-12-20T10:00:00.000Z';
    results.push(
      {
        rows: [
          {
            key: 'k',
            book_id: 4,
            file_id: 9,
            title: 'Book',
            state: 'ready',
            scenes: 2,
            done: 5,
            total: 5,
            model: 'm',
            cost_micros: '1500',
            error: null,
            started_at: startedAt,
            finished_at: new Date(startedAt),
            started_by: 'Hads',
          },
        ],
      },
      { rows: [{ total: 1 }] },
    );
    const page = await repository.list({ search: 'bo', sort: 'cost', direction: 'asc', offset: 0, limit: 50 });
    expect(page.total).toBe(1);
    expect(page.rows[0]).toMatchObject({ key: 'k', bookId: 4, costMicros: 1500, startedAt: new Date(startedAt), finishedAt: new Date(startedAt) });
  });

  it('summarizes every scan', async () => {
    results.push(
      { rows: [{ scans: 3, ready: 2, failed: 1, running: 0, with_scenes: 1, cost_micros: '30000', median_cost_micros: 12000 }] },
      { rows: [{ model: 'm', scans: 3, average_cost_micros: '10000' }] },
    );
    await expect(repository.summary()).resolves.toEqual({
      scans: 3,
      ready: 2,
      failed: 1,
      running: 0,
      withScenes: 1,
      costMicros: 30_000,
      medianCostMicros: 12_000,
      models: [{ model: 'm', scans: 3, averageCostMicros: 10_000 }],
    });
  });

  it('keeps the queue: adds, takes the oldest, removes and counts', async () => {
    results.push([{ bookId: 1 }], [{ bookId: 1, fileId: 9 }], [], [], [{ bookId: 1 }, { bookId: 2 }], [{ count: 4 }], [{ bookId: 2 }]);
    await expect(repository.enqueue([{ bookId: 1, fileId: 9, requestedBy: 7 }])).resolves.toBe(1);
    expect(calls).toContain('onConflictDoNothing');
    await expect(repository.enqueue([])).resolves.toBe(0);
    await expect(repository.nextQueued()).resolves.toEqual({ bookId: 1, fileId: 9 });
    await expect(repository.nextQueued()).resolves.toBeNull();
    await repository.dequeue(1);
    await expect(repository.clearQueue()).resolves.toBe(2);
    await expect(repository.queuedCount()).resolves.toBe(4);
    await expect(repository.queuedAmong([2, 3])).resolves.toEqual(new Set([2]));
    await expect(repository.queuedAmong([])).resolves.toEqual(new Set());
  });
});
