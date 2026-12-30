import { describe, expect, it } from 'vitest';

import { pickRecord, readRecord, searchTitle, type RomanceIoRecord } from './romance-io-match';

const record = (title: string, authors: string[], id = title): RomanceIoRecord => ({ id, title, authors, spice: null });

describe('pickRecord', () => {
  const pick = (title: string, authors: string[], ...records: RomanceIoRecord[]) => pickRecord({ title, authors }, records)?.id ?? null;

  it.each([
    ['case, punctuation and a leading article', "The Lady's Guide", "lady's guide"],
    ['a series in brackets', 'Velvet Nights (Night Court, #1)', 'Velvet Nights'],
    ['a subtitle on one side', 'Velvet Nights: A Novel', 'Velvet Nights'],
  ])('ignores %s', (_, ours, theirs) => {
    expect(pick(ours, ['Mara Quill'], record(theirs, ['Mara Quill'], 'x'))).toBe('x');
  });

  it.each([
    ['a longer title', 'Velvet', 'Velvet Nights'],
    ['another volume', 'Velvet Nights 1', 'Velvet Nights 2'],
    ['a different subtitle', 'Dune: House Atreides', 'Dune: The Machine Crusade'],
  ])('refuses %s', (_, ours, theirs) => {
    expect(pick(ours, ['Mara Quill'], record(theirs, ['Mara Quill']))).toBeNull();
  });

  it('needs an author to agree, allowing initials and spacing', () => {
    expect(pick('Bound', ['Mara Quill'], record('Bound', ['Tess Holloway']))).toBeNull();
    expect(pick('Bound', ['Mara Quill'], record('Bound', []))).toBeNull();
    expect(pick('Bound', ['M. Quill'], record('Bound', ['Mara Quill']))).toBe('Bound');
    expect(pick('Bound', ['Mary Quill'], record('Bound', ['Mara Quill']))).toBeNull();
    expect(pick('Bound', ['Mara J. Quill'], record('Bound', ['Mara Quill']))).toBe('Bound');
    expect(pick('Bound', ['E. L. James'], record('Bound', ['EL James']))).toBe('Bound');
    expect(pick('Bound', ['Narrator', 'Mara Quill'], record('Bound', ['Mara Quill']))).toBe('Bound');
  });

  it('refuses titles that are only punctuation', () => {
    expect(pick('!!!', ['Mara Quill'], record('???', ['Mara Quill']))).toBeNull();
  });

  it('prefers the same title over one that only shares the main part', () => {
    const records = [record('Bound: The Novella', ['Mara Quill'], 'novella'), record('Bound', ['Mara Quill'], 'novel')];
    expect(pick('Bound', ['Mara Quill'], ...records)).toBe('novel');
  });
});

describe('searchTitle', () => {
  it('leaves out the subtitle and series', () => {
    expect(searchTitle('Velvet Nights: A Novel (Night Court, #1)')).toBe('Velvet Nights');
    expect(searchTitle('Catch-22')).toBe('Catch-22');
    expect(searchTitle('(Un)bound')).toBe('bound');
  });
});

describe('readRecord', () => {
  it('reads the id, title, authors and spice level', () => {
    expect(
      readRecord({ providerId: 'a1', title: 'Bound', authors: ['Mara Quill'], genres: ['Romance', 'Spice: 5/5 - Explicit and plentiful'] }),
    ).toEqual({
      id: 'a1',
      title: 'Bound',
      authors: ['Mara Quill'],
      spice: { level: 5, label: 'Explicit and plentiful' },
    });
    expect(readRecord({ providerId: 'a1', title: 'Bound', author: 'Mara Quill' })).toMatchObject({ authors: ['Mara Quill'], spice: null });
  });

  it('drops a record without an id or title', () => {
    expect(readRecord(null)).toBeNull();
    expect(readRecord({ title: 'Bound' })).toBeNull();
    expect(readRecord({ providerId: 'a1', title: ' ' })).toBeNull();
  });
});
