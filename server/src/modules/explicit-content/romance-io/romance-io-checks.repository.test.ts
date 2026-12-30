import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RomanceIoChecksRepository } from './romance-io-checks.repository';

type Db = ConstructorParameters<typeof RomanceIoChecksRepository>[0];

/** What the statements do to real rows is covered in test/romance-io-explicit.e2e-spec.ts. */
describe('RomanceIoChecksRepository', () => {
  const execute = vi.fn();
  const limit = vi.fn();
  const db = {
    execute,
    transaction: (work: (tx: unknown) => unknown) => work({ execute }),
    select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
  };
  const repository = new RomanceIoChecksRepository(db as unknown as Db);
  const statement = (call: number) => new PgDialect().sqlToQuery(execute.mock.calls[call][0] as SQL).sql;

  beforeEach(() => vi.resetAllMocks());

  it('finds the check or null', async () => {
    limit.mockResolvedValueOnce([{ bookId: 5 }]).mockResolvedValueOnce([]);
    await expect(repository.find(5)).resolves.toEqual({ bookId: 5 });
    await expect(repository.find(6)).resolves.toBeNull();
  });

  it('maps the due books and the counts', async () => {
    execute.mockResolvedValueOnce({ rows: [{ book_id: '5', title: 'Bound', authors: ['Mara Quill'], romance_io_id: null }] });
    await expect(repository.findDue(10)).resolves.toEqual([{ bookId: 5, title: 'Bound', authors: ['Mara Quill'], romanceIoId: null }]);
    execute.mockResolvedValueOnce({ rows: [{ checked: '1', total: '2', marked: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await expect(repository.counts()).resolves.toEqual({ checked: 1, total: 2, marked: 0 });
    await expect(repository.counts()).resolves.toEqual({ checked: 0, total: 0, marked: 0 });
  });

  it('keeps the level read earlier when a look failed', async () => {
    execute.mockResolvedValueOnce({ rows: [{ book_id: 5 }] }).mockResolvedValueOnce({ rows: [] });
    await expect(repository.save({ bookId: 5, outcome: 'failed' })).resolves.toBe(true);
    await expect(repository.save({ bookId: 6, outcome: 'no_match' })).resolves.toBe(false);
    expect(statement(0)).not.toContain('level = excluded.level');
    expect(statement(1)).toContain('level = excluded.level');
  });

  it('marks nothing when the level is Off', async () => {
    execute.mockResolvedValueOnce({ rows: [{ book_id: 5 }] });
    await expect(repository.applyLevel(null)).resolves.toEqual({ marked: [], cleared: [5] });
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ book_id: 6 }] });
    await expect(repository.applyLevel(4)).resolves.toEqual({ marked: [6], cleared: [] });
  });

  it('says whether a book was newly marked', async () => {
    execute.mockResolvedValueOnce({ rows: [{ book_id: 5 }] }).mockResolvedValueOnce({ rows: [] });
    await expect(repository.markBook(5, 4)).resolves.toBe(true);
    await expect(repository.markBook(5, 4)).resolves.toBe(false);
  });
});
