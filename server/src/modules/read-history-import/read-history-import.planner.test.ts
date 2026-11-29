import { describe, expect, it } from 'vitest';

import { decideStatus, ReadHistoryImportPlanner, summarize, toStoredRating } from './read-history-import.planner';
import type { ExternalReadRecord, ReadHistoryLocalBook } from './read-history-import.types';

function local(overrides: Partial<ReadHistoryLocalBook> = {}): ReadHistoryLocalBook {
  return {
    bookId: 1,
    primaryFileId: 11,
    primaryFileFormat: 'epub',
    title: 'Dune',
    isbn13: '9780441013593',
    isbn10: null,
    audibleId: null,
    hardcoverMetadataId: null,
    authors: ['Frank Herbert'],
    status: null,
    startedAt: null,
    finishedAt: null,
    progress: null,
    rating: null,
    ...overrides,
  };
}

function record(overrides: Partial<ExternalReadRecord> = {}): ExternalReadRecord {
  return {
    key: 'k1',
    title: 'Dune',
    authors: ['Frank Herbert'],
    isbns: ['9780441013593'],
    asin: null,
    statusLabel: 'Read',
    status: 'read',
    reads: [{ startedOn: '2021-01-02', finishedOn: '2021-01-20' }],
    progressPercent: null,
    positionSeconds: null,
    sourceRating: null,
    ...overrides,
  };
}

describe('decideStatus', () => {
  it('fills an empty status and lets a finished read win over an unfinished one', () => {
    expect(decideStatus('reading', null)).toBe(true);
    expect(decideStatus('abandoned', 'want_to_read')).toBe(true);
    expect(decideStatus('read', 'abandoned')).toBe(true);
    expect(decideStatus('read', 'reading')).toBe(true);
    expect(decideStatus('read', 'on_hold')).toBe(true);
  });

  it('never replaces a finished book or a status already set', () => {
    expect(decideStatus('abandoned', 'read')).toBe(false);
    expect(decideStatus('reading', 'read')).toBe(false);
    expect(decideStatus('read', 'read')).toBe(false);
    expect(decideStatus('reading', 'abandoned')).toBe(false);
    expect(decideStatus('want_to_read', 'want_to_read')).toBe(false);
    expect(decideStatus('read', 'not_interested')).toBe(false);
  });
});

describe('toStoredRating', () => {
  it('keeps quarter stars exactly and snaps anything finer to an eighth step', () => {
    expect(toStoredRating(4.25)).toBe(4.25);
    expect(toStoredRating(4.5)).toBe(4.5);
    expect(toStoredRating(0.25)).toBe(0.25);
    expect(toStoredRating(3.3)).toBe(3.25);
    expect(toStoredRating(0)).toBeNull();
    expect(toStoredRating(null)).toBeNull();
  });
});

describe('ReadHistoryImportPlanner', () => {
  it('matches on ISBN, including an ISBN-10 against an ISBN-13', async () => {
    const [byThirteen] = await new ReadHistoryImportPlanner([local()]).plan([record()]);
    expect(byThirteen).toMatchObject({ localBookId: 1, matchMethod: 'isbn', outcome: 'will_update', setsStatus: true });

    const [byTen] = await new ReadHistoryImportPlanner([local()]).plan([record({ isbns: ['0441013597'], title: 'Other' })]);
    expect(byTen).toMatchObject({ localBookId: 1, matchMethod: 'isbn' });
  });

  it('matches audiobooks on ASIN first', async () => {
    const [row] = await new ReadHistoryImportPlanner([local({ audibleId: 'B002V1OF70', isbn13: null })]).plan([
      record({ asin: 'b002v1of70', isbns: [] }),
    ]);
    expect(row).toMatchObject({ matchMethod: 'asin', outcome: 'will_update' });
  });

  it('needs review when matched on title and author only', async () => {
    const [row] = await new ReadHistoryImportPlanner([local({ isbn13: null })]).plan([record({ isbns: [] })]);
    expect(row).toMatchObject({ matchMethod: 'title_author', outcome: 'needs_review' });
  });

  it('keeps a finished book as finished but still adds a missing rating', async () => {
    const [row] = await new ReadHistoryImportPlanner([local({ status: 'read' })]).plan([record({ status: 'abandoned', sourceRating: 3.75 })]);
    expect(row).toMatchObject({ setsStatus: false, setsRating: true, rating: 3.75, outcome: 'will_update' });
  });

  it('is up to date when BookOrbit already has the status and rating', async () => {
    const [row] = await new ReadHistoryImportPlanner([local({ status: 'read', rating: 5 })]).plan([record({ sourceRating: 2 })]);
    expect(row).toMatchObject({ outcome: 'up_to_date', reason: 'Already finished in BookOrbit' });
  });

  it('sets progress only for an unfinished book without progress', async () => {
    const reading = record({ status: 'reading', reads: [{ startedOn: '2024-01-01', finishedOn: null }], progressPercent: 42.5 });
    const [fresh] = await new ReadHistoryImportPlanner([local()]).plan([reading]);
    expect(fresh).toMatchObject({ setsStatus: true, setsProgress: true, finishedOn: null, startedOn: '2024-01-01' });

    const [already] = await new ReadHistoryImportPlanner([local({ progress: 10 })]).plan([reading]);
    expect(already!.setsProgress).toBe(false);
  });

  it('reports unmatched and skipped rows', async () => {
    const rows = await new ReadHistoryImportPlanner([local()]).plan([
      record({ key: 'a', title: 'Nothing Like It', authors: ['Nobody'], isbns: [] }),
      record({ key: 'b', status: null }),
    ]);
    expect(rows.map((row) => row.outcome)).toEqual(['unmatched', 'skipped']);
    expect(summarize(rows)).toMatchObject({ total: 2, unmatched: 1, skipped: 1, willUpdate: 0 });
  });

  it('skips an ISBN that two BookOrbit books share', async () => {
    const [row] = await new ReadHistoryImportPlanner([local(), local({ bookId: 2 })]).plan([record()]);
    expect(row).toMatchObject({ outcome: 'skipped' });
  });
});
