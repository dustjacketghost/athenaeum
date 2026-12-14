import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_CONTENT_FILTER_RULES } from '@bookorbit/types';

import { AgeGroupsRepository } from './age-groups.repository';

type Db = ConstructorParameters<typeof AgeGroupsRepository>[0];

/** Any query chain resolves to the next queued result. */
function fakeDb(results: unknown[]) {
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
          if (key === 'values' && Array.isArray(args[0])) calls.push(`rows:${(args[0] as unknown[]).length}`);
          if (key === 'execute') {
            const rows = results.shift() ?? [];
            return Promise.resolve({ rows });
          }
          return chain;
        };
      },
    },
  );
  return { db: chain as unknown as Db, calls };
}

const group = { id: 1, name: 'Adult', ages: null, icon: null, position: 0, createdAt: new Date() };

describe('AgeGroupsRepository', () => {
  let results: unknown[];
  let calls: string[];
  let repository: AgeGroupsRepository;

  beforeEach(() => {
    results = [];
    const fake = fakeDb(results);
    calls = fake.calls;
    repository = new AgeGroupsRepository(fake.db);
  });

  it('assigns only to books without an age group, and reads current age groups and restrictions', async () => {
    results.push([{ bookId: 5 }], [{ bookId: 5, ageGroupId: 2 }], [{ name: 'adult' }], [{ total: 3 }]);
    await expect(repository.assignIfUnset([5, 6, 5], 2)).resolves.toEqual([5]);
    expect(calls).toContain('onConflictDoNothing');
    await expect(repository.currentFor([5, 6])).resolves.toEqual(new Map([[5, 2]]));
    await expect(repository.restrictedGenreNames()).resolves.toEqual(new Set(['adult']));
    await expect(repository.limitsHiding(2)).resolves.toBe(3);
  });

  it('lists, finds and finds by name', async () => {
    results.push([group], [group], [], [group], []);
    await expect(repository.list()).resolves.toEqual([group]);
    await expect(repository.find(1)).resolves.toEqual(group);
    await expect(repository.find(2)).resolves.toBeNull();
    await expect(repository.findByName('adult')).resolves.toEqual(group);
    await expect(repository.findByName('adult', 1)).resolves.toBeNull();
  });

  it('counts books per age group and tells whether the list is empty', async () => {
    results.push([{ id: 1, books: '3' }], [{ n: 0 }], [{ n: '2' }]);
    await expect(repository.bookCounts()).resolves.toEqual(new Map([[1, 3]]));
    await expect(repository.isEmpty()).resolves.toBe(true);
    await expect(repository.isEmpty()).resolves.toBe(false);
  });

  it('adds age groups at the end of the list', async () => {
    await repository.insertMany([]);
    expect(calls).not.toContain('insert');
    await repository.insertMany([{ name: 'Adult', position: 0 }]);
    expect(calls).toContain('onConflictDoNothing');
    results.push([{ next: 4 }], [group]);
    await expect(repository.create({ name: 'Adult', ages: null, icon: null })).resolves.toEqual(group);
  });

  it('updates, removes and reorders', async () => {
    results.push([group], [], [{ id: 1 }], []);
    await expect(repository.update(1, { name: 'Adult' })).resolves.toEqual(group);
    await expect(repository.update(2, { name: 'Adult' })).resolves.toBeNull();
    await expect(repository.remove(1)).resolves.toBe(true);
    await expect(repository.remove(2)).resolves.toBe(false);
    await repository.reorder([2, 1]);
    expect(calls.filter((call) => call === 'transaction')).toHaveLength(1);
  });

  it('reads a book age group', async () => {
    results.push([{ id: 3 }], []);
    await expect(repository.findForBook(7)).resolves.toBe(3);
    await expect(repository.findForBook(8)).resolves.toBeNull();
  });

  it('sets and clears books in batches, returning those that changed', async () => {
    await expect(repository.setForBooks([], 1)).resolves.toEqual([]);
    const ids = Array.from({ length: 1500 }, (_, i) => i + 1);
    results.push([{ bookId: 1 }], [{ bookId: 1200 }]);
    await expect(repository.setForBooks([...ids, 1], 2)).resolves.toEqual([1, 1200]);
    expect(calls.filter((call) => call.startsWith('rows:'))).toEqual(['rows:1000', 'rows:500']);
    results.push([{ bookId: 4 }]);
    await expect(repository.setForBooks([4], null)).resolves.toEqual([4]);
    expect(calls).toContain('delete');
  });

  it('keeps every listed book for unfiltered people and checks the rest', async () => {
    await expect(repository.visibleIds([1, 1, 2], null)).resolves.toEqual(new Set([1, 2]));
    results.push([{ id: 2 }]);
    await expect(repository.visibleIds([1, 2], EMPTY_CONTENT_FILTER_RULES)).resolves.toEqual(new Set([2]));
  });

  it('reads books whose genres name age groups', async () => {
    results.push([
      { book_id: '5', age_group_ids: ['1'], genre_names: ['Adult'], current_id: null },
      { book_id: 6, age_group_ids: [1, 2], genre_names: ['Adult', 'Young Adult'], current_id: '2' },
    ]);
    await expect(repository.genreMatches()).resolves.toEqual([
      { bookId: 5, ageGroupIds: [1], genreNames: ['Adult'], currentAgeGroupId: null },
      { bookId: 6, ageGroupIds: [1, 2], genreNames: ['Adult', 'Young Adult'], currentAgeGroupId: 2 },
    ]);
  });

  it('saves a limit, and removes it when it hides nothing', async () => {
    const limit = { userId: 9, hiddenAgeGroupIds: [1], hideUnassigned: false, updatedAt: new Date() };
    results.push([limit], [], [limit]);
    await expect(repository.findLimit(9)).resolves.toEqual(limit);
    await expect(repository.findLimit(8)).resolves.toBeNull();
    await expect(repository.saveLimit(9, [1], false)).resolves.toEqual(limit);
    await expect(repository.saveLimit(9, [], false)).resolves.toBeNull();
    expect(calls).toContain('delete');
  });

  it('finds a person', async () => {
    results.push([{ id: 9, isSuperuser: false }], []);
    await expect(repository.findUser(9)).resolves.toEqual({ id: 9, isSuperuser: false });
    await expect(repository.findUser(10)).resolves.toBeNull();
  });
});
