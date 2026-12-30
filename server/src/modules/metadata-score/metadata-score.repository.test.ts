import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { bookMetadata } from '../../db/schema';
import { METADATA_SCORE_BASE_SELECT, MetadataScoreRepository } from './metadata-score.repository';

describe('METADATA_SCORE_BASE_SELECT', () => {
  it('checks for an M4B on the scored book, not on any book', () => {
    const pool = new Pool();
    const { sql } = drizzle(pool).select(METADATA_SCORE_BASE_SELECT).from(bookMetadata).toSQL();
    void pool.end();

    expect(sql).toContain('where f.book_id = book_metadata.book_id and');
  });

  it('checks for an age group on the scored book', () => {
    const pool = new Pool();
    const { sql } = drizzle(pool).select(METADATA_SCORE_BASE_SELECT).from(bookMetadata).toSQL();
    void pool.end();

    expect(sql).toContain('from book_age_groups a where a.book_id = book_metadata.book_id');
  });
});

describe('MetadataScoreRepository', () => {
  it('saves a score without moving the time the metadata last changed', async () => {
    const set = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    const repository = new MetadataScoreRepository({ update: vi.fn().mockReturnValue({ set }) } as never);

    await repository.updateMetadataScore(12, 87);

    expect(set).toHaveBeenCalledWith({ metadataScore: 87, updatedAt: sql`${bookMetadata.updatedAt}` });
  });
});
