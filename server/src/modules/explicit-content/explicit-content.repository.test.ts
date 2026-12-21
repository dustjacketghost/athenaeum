import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_CONTENT_FILTER_RULES } from '@bookorbit/types';

import { ExplicitContentRepository } from './explicit-content.repository';

type Db = ConstructorParameters<typeof ExplicitContentRepository>[0];

/** Any query chain resolves to the next queued result. */
function fakeDb(results: unknown[][]) {
  const calls: string[] = [];
  const chain: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, key: string) {
        if (key === 'transaction') {
          return (work: (tx: unknown) => unknown) => {
            calls.push('transaction');
            return work(chain);
          };
        }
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

describe('ExplicitContentRepository', () => {
  let results: unknown[][];
  let repository: ExplicitContentRepository;
  let calls: string[];

  beforeEach(() => {
    results = [];
    const fake = fakeDb(results);
    calls = fake.calls;
    repository = new ExplicitContentRepository(fake.db);
  });

  it('finds the flag row or null', async () => {
    results.push([{ bookId: 7, explicit: true }], []);
    await expect(repository.find(7)).resolves.toEqual({ bookId: 7, explicit: true });
    await expect(repository.find(8)).resolves.toBeNull();
  });

  it('saves a manual decision', async () => {
    results.push([{ bookId: 7, explicit: false, source: 'manual' }]);
    await expect(repository.setManual(7, false)).resolves.toEqual({ bookId: 7, explicit: false, source: 'manual' });
    expect(calls).toContain('onConflictDoUpdate');
  });

  it('marks scanned books once each, in batches, and returns the new ones', async () => {
    await expect(repository.markScanned([])).resolves.toEqual([]);
    const files = Array.from({ length: 1500 }, (_, i) => ({ bookId: i + 1, fileId: 1 }));
    files.push({ bookId: 1, fileId: 2 });
    results.push([{ bookId: 1 }], [{ bookId: 1200 }]);
    await expect(repository.markScanned(files)).resolves.toEqual([1, 1200]);
    expect(calls.filter((call) => call.startsWith('rows:'))).toEqual(['rows:1000', 'rows:500']);
  });

  it('clears flags once per book, newest scan first, in batches, and returns the cleared books', async () => {
    await expect(repository.clearScanned([])).resolves.toEqual([]);
    const older = new Date('2026-12-20T10:00:00Z');
    const newer = new Date('2026-12-21T10:00:00Z');
    const files = Array.from({ length: 1200 }, (_, i) => ({ bookId: i + 1, fileId: 1, scannedAt: older }));
    files.push({ bookId: 1, fileId: 2, scannedAt: newer });
    results.push({ rows: [{ book_id: 1 }] } as unknown as unknown[], { rows: [{ book_id: '1100' }] } as unknown as unknown[]);
    await expect(repository.clearScanned(files)).resolves.toEqual([1, 1100]);
    expect(calls.filter((call) => call === 'execute')).toHaveLength(2);
    expect(calls).toContain('transaction');
  });

  it('names the flagged file only while the scan mark stands', async () => {
    results.push([{ explicit: true, source: 'scene_skip', fileId: 4 }], [{ explicit: true, source: 'manual', fileId: null }], []);
    await expect(repository.flaggedFile(7)).resolves.toBe(4);
    await expect(repository.flaggedFile(7)).resolves.toBeNull();
    await expect(repository.flaggedFile(7)).resolves.toBeNull();
  });

  it('reads titles by book', async () => {
    await expect(repository.titles([])).resolves.toEqual(new Map());
    results.push([{ bookId: 7, title: 'Dune' }]);
    await expect(repository.titles([7])).resolves.toEqual(new Map([[7, 'Dune']]));
  });

  it('lists reviewer ids', async () => {
    results.push([{ id: 1 }, { id: 2 }]);
    await expect(repository.reviewers(7)).resolves.toEqual([1, 2]);
  });
  it('saves one manual decision on many books once each, in batches, and returns the changed ones', async () => {
    const ids = Array.from({ length: 1500 }, (_, i) => i + 1);
    ids.push(1);
    results.push([{ bookId: 1 }], [{ bookId: 1200 }]);
    await expect(repository.setManualMany(ids, true)).resolves.toEqual([1, 1200]);
    expect(calls.filter((call) => call.startsWith('rows:'))).toEqual(['rows:1000', 'rows:500']);
    expect(calls).toContain('onConflictDoUpdate');
    expect(calls.filter((call) => call === 'transaction')).toHaveLength(1);
    await expect(repository.setManualMany([], true)).resolves.toEqual([]);
  });

  it('finds which listed books content filters let a person see, in batches', async () => {
    await expect(repository.visibleIds([3, 4, 3], null)).resolves.toEqual(new Set([3, 4]));
    expect(calls).toEqual([]);
    const ids = Array.from({ length: 1200 }, (_, i) => i + 1);
    results.push([{ id: 1 }], [{ id: 1100 }]);
    await expect(repository.visibleIds(ids, EMPTY_CONTENT_FILTER_RULES)).resolves.toEqual(new Set([1, 1100]));
    expect(calls.filter((call) => call === 'select')).toHaveLength(2);
  });
});
