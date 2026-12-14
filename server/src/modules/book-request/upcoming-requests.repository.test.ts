import { drizzle } from 'drizzle-orm/node-postgres';
import { describe, expect, it } from 'vitest';

import * as schema from '../../db/schema';
import { UpcomingRequestsRepository } from './upcoming-requests.repository';

/** Records each statement the repository builds instead of running it. */
function makeRepo() {
  const statements: { sql: string; params: unknown[] }[] = [];
  const client = {
    query: (query: { text: string }, params: unknown[]) => {
      statements.push({ sql: query.text, params });
      return Promise.resolve({ rows: [], rowCount: 0, fields: [] });
    },
  };
  const repo = new UpcomingRequestsRepository(drizzle(client as never, { schema }) as never);
  return { repo, statements };
}

describe('UpcomingRequestsRepository.findOutOn', () => {
  it('reads one user’s own and followed requests out that day, leaving out hidden and closed ones', async () => {
    const { repo, statements } = makeRepo();

    const result = await repo.findOutOn(7, '2026-12-15', 24);

    expect(result).toEqual({ rows: [], total: 0 });
    expect(statements).toHaveLength(2);
    for (const { sql, params } of statements) {
      expect(sql).toContain('"book_requests"."published_date" = $');
      expect(sql).toContain('from "book_request_subscribers"');
      expect(sql).toContain('not in (select "request_id" from "book_request_dismissals"');
      expect(sql).toContain('"book_requests"."status" not in');
      expect(params).toEqual(expect.arrayContaining(['2026-12-15', 7, 'rejected', 'cancelled']));
    }
    expect(statements[0]!.sql).toContain('limit $');
    expect(statements[1]!.sql).toContain('count(distinct least(');
  });

  it('looks up named halves under the same rules, and skips the query for none', async () => {
    const { repo, statements } = makeRepo();

    await expect(repo.findOutOnByIds(7, '2026-12-15', [])).resolves.toEqual([]);
    expect(statements).toHaveLength(0);

    await repo.findOutOnByIds(7, '2026-12-15', [4]);
    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).toContain('not in (select "request_id" from "book_request_dismissals"');
    expect(statements[0]!.sql).toContain('"book_requests"."id" in ($');
    expect(statements[0]!.params).toEqual(expect.arrayContaining(['2026-12-15', 7, 4]));
  });
});
