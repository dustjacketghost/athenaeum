import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { NewReleasesRepository } from './new-releases.repository';

function makeRepo() {
  const execute = vi.fn().mockResolvedValue({ rows: [] });
  const repo = new NewReleasesRepository({ execute } as never);
  const compiled = () => new PgDialect().sqlToQuery(execute.mock.calls[0]![0] as SQL);
  return { repo, compiled };
}

const WINDOW = { retentionDays: 30 };

describe('NewReleasesRepository.listForUser', () => {
  it('leaves out a book the user has an active request for', async () => {
    const { repo, compiled } = makeRepo();
    await repo.listForUser(5, WINDOW, 100);
    const { sql } = compiled();
    expect(sql).toContain('NOT EXISTS');
    expect(sql).toContain('lower(br.title) = lower(r.title)');
  });

  it('lists requested books along with the hidden ones', async () => {
    const { repo, compiled } = makeRepo();
    await repo.listForUser(5, WINDOW, 100, { includeHidden: true });
    expect(compiled().sql).not.toContain('NOT EXISTS');
  });
});

describe('NewReleasesRepository.findPendingAutoRequests', () => {
  it('files requests for everything followed, or only for books of a followed series', async () => {
    const { repo, compiled } = makeRepo();
    await repo.findPendingAutoRequests('series', 10);
    const { sql, params } = compiled();
    expect(sql).toContain("= 'request'");
    expect(sql).toContain("= 'series' AND f.kind = 'series'");
    expect(params).toContain('series');
  });

  it('files requests for a series switched on by itself, under any name it was found by', async () => {
    const { repo, compiled } = makeRepo();
    await repo.findPendingAutoRequests('suggest', 10);
    const { sql } = compiled();
    expect(sql).toContain("(f.kind = 'series' AND f.auto_request)");
    expect(sql).toContain('f.name_key = ANY(r.series_keys)');
  });
});

describe('NewReleasesRepository series provider ids', () => {
  it('reads the Hardcover ids of a followed series', async () => {
    const { repo, compiled } = makeRepo();
    await repo.findSeriesHardcoverIds('thesaga');
    const { sql, params } = compiled();
    expect(sql).toContain('SELECT bm.hardcover_id AS provider_id');
    expect(sql).toContain("bm.hardcover_id <> ''");
    expect(params).toEqual(['thesaga', 5]);
  });

  it('reads the Audible ids of a library series in the libraries the user can open', async () => {
    const { repo, compiled } = makeRepo();
    await repo.findLibrarySeriesAudibleAsins(7, [1, 2]);
    const { sql, params } = compiled();
    expect(sql).toContain('SELECT bm.audible_id AS provider_id');
    expect(params).toEqual([7, 1, 2, 3]);
  });

  it('passes over ids kept for a same-named series by another author', async () => {
    const rows = [
      { authorHint: 'Bob Other', hardcoverIds: ['bobs-book'], audibleAsins: ['B0BOB'] },
      { authorHint: 'Jane  Writer', hardcoverIds: ['janes-book'], audibleAsins: [] },
      { authorHint: null, hardcoverIds: [], audibleAsins: ['B0ANY'] },
    ];
    const chain = { from: () => chain, where: () => chain, orderBy: () => chain, limit: () => Promise.resolve(rows) };
    const repo = new NewReleasesRepository({ select: () => chain } as never);
    expect(await repo.findFollowSiteIds('thesaga', 'Jane Writer')).toEqual({ hardcoverIds: ['janes-book'], audibleAsins: ['B0ANY'] });
    expect((await repo.findFollowSiteIds('thesaga', null)).hardcoverIds).toEqual(['bobs-book', 'janes-book']);
  });
});

describe('NewReleasesRepository.findDueDetails', () => {
  it('takes only listed books whose details are missing or old, never looked up first', async () => {
    const { repo, compiled } = makeRepo();
    await repo.findDueDetails(50, { retentionDays: 60, freshDays: 7, emptyFreshDays: 1, language: 'en', strictLanguage: false });
    const { sql, params } = compiled();
    expect(sql).toContain('r.details IS NULL');
    expect(sql).toContain('r.owned_book_id IS NULL');
    expect(sql).toContain('FROM release_follows f');
    expect(sql).toContain('ORDER BY (r.details IS NOT NULL), r.release_date, r.id');
    expect(params).toEqual(expect.arrayContaining([60, 7, 1, 50]));
  });
});
