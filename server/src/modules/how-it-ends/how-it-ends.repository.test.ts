import { beforeEach, describe, expect, it } from 'vitest';

import { HowItEndsRepository } from './how-it-ends.repository';

type Db = ConstructorParameters<typeof HowItEndsRepository>[0];

/** Every query resolves to the next queued result, in the order the queries were started. */
function fakeDb(results: unknown[]) {
  const query = () => {
    const rows = results.shift() ?? [];
    const chain: Record<string, unknown> = new Proxy(
      {},
      { get: (_target, key: string) => (key === 'then' ? (resolve: (value: unknown) => void) => resolve(rows) : () => chain) },
    );
    return chain;
  };
  return { select: query, insert: query, update: query, execute: query } as unknown as Db;
}

const earlier = new Date('2026-12-20T10:00:00Z');
const later = new Date('2026-12-21T10:00:00Z');

describe('HowItEndsRepository', () => {
  let results: unknown[];
  let repository: HowItEndsRepository;

  beforeEach(() => {
    results = [];
    repository = new HowItEndsRepository(fakeDb(results));
  });

  it('takes whichever of the ebook and the audiobook was used last', async () => {
    const read = { fileId: 4, percentage: 20, cfi: 'epubcfi(/6/8!/4)', at: earlier };
    results.push([read], [{ percentage: 45, at: later }]);
    await expect(repository.latestSpot(7, [1])).resolves.toEqual({ fileId: null, percentage: 45, cfi: null, at: later });
    results.push([{ ...read, at: later }], [{ percentage: 45, at: earlier }]);
    await expect(repository.latestSpot(7, [1])).resolves.toMatchObject({ fileId: 4, percentage: 20 });
    results.push([], [{ percentage: 45, at: earlier }]);
    await expect(repository.latestSpot(7, [1])).resolves.toMatchObject({ percentage: 45 });
    await expect(repository.latestSpot(7, [1])).resolves.toBeNull();
  });

  it('answers null when nothing is kept or one is already being written', async () => {
    await expect(repository.find(7, 1)).resolves.toBeNull();
    await expect(repository.start({ userId: 7, bookId: 1, fromSection: 2, total: 3 })).resolves.toBeNull();
    results.push([{ state: 'running' }]);
    await expect(repository.start({ userId: 7, bookId: 1, fromSection: 2, total: 3 })).resolves.toEqual({ state: 'running' });
  });

  it('lists linked editions and counts summaries a restart cut off', async () => {
    results.push({ rows: [{ book_id: 2 }, { book_id: 5 }] });
    await expect(repository.linkedBookIds(1)).resolves.toEqual([2, 5]);
    results.push([{ bookId: 1 }]);
    await expect(repository.failStale()).resolves.toBe(1);
  });

  it('adds up what earlier summaries cost', async () => {
    await expect(repository.costHistory('m')).resolves.toEqual({ summaries: 0, stretches: 0, costMicros: 0 });
    results.push([{ summaries: 2, stretches: 12, costMicros: 30_000 }]);
    await expect(repository.costHistory('m')).resolves.toEqual({ summaries: 2, stretches: 12, costMicros: 30_000 });
  });
});
