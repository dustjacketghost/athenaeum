import type { BookDockMetadata } from '@bookorbit/types';
import { describe, expect, it } from 'vitest';

import { computeConfidenceBreakdown } from './book-dock-match-score';

const FILE_ISBN = '9780441013593';
const OTHER_ISBN = '9780306406157';

function score(embedded: BookDockMetadata, fetched: BookDockMetadata, fileName?: string): number {
  return computeConfidenceBreakdown(embedded, fetched, fileName).score;
}

function points(embedded: BookDockMetadata, fetched: BookDockMetadata, fileName?: string): Record<string, number> {
  const breakdown = computeConfidenceBreakdown(embedded, fetched, fileName);
  if (breakdown.kind !== 'fields') throw new Error('expected a breakdown by field');
  return Object.fromEntries(breakdown.parts.map((part) => [part.field, part.points]));
}

describe('computeConfidenceBreakdown', () => {
  it('lets a matching ISBN-13 decide the score outright', () => {
    expect(computeConfidenceBreakdown({ isbn13: FILE_ISBN }, { isbn13: '978-0-441-01359-3' })).toEqual({ kind: 'isbn', match: 'isbn13', score: 95 });
  });

  it('shows the points per field and which fields had nothing to compare', () => {
    expect(
      computeConfidenceBreakdown(
        { title: 'Dune', authors: ['Herbert, Frank'] },
        { title: 'Dune', authors: ['Frank Herbert'], publishedYear: 1965, seriesName: 'Dune' },
      ),
    ).toEqual({
      kind: 'fields',
      score: 100,
      parts: [
        { field: 'title', points: 65, max: 65, compared: true },
        { field: 'authors', points: 35, max: 35, compared: true },
        { field: 'year', points: 0, max: 0, compared: false },
        { field: 'series', points: 0, max: 0, compared: false },
      ],
    });
  });

  it('adds up to the score for a partial match', () => {
    const breakdown = computeConfidenceBreakdown(
      { title: 'The Way of Kings', authors: ['Brandon Sanderson'], publishedYear: 2010, isbn13: FILE_ISBN },
      { title: 'Way of Kings Prime', authors: ['Brandon Sanderson'], publishedYear: 2016, isbn13: OTHER_ISBN },
    );
    if (breakdown.kind !== 'fields') throw new Error('expected a breakdown by field');
    expect(breakdown.parts.reduce((total, part) => total + part.points, 0)).toBe(breakdown.score);
    expect(breakdown.parts.find((part) => part.field === 'year')).toEqual({ field: 'year', points: 0, max: 6, compared: true });
  });

  it.each([
    ['nothing else', {}],
    ['a year', { publishedYear: 1965 }],
    ['a series', { seriesName: 'Dune' }],
    ['a year and a series', { publishedYear: 1965, seriesName: 'Dune' }],
  ])('makes the fields that count worth 100 points with %s to compare', (_label, extra) => {
    const book = { title: 'Dune', authors: ['Frank Herbert'], ...extra };
    const breakdown = computeConfidenceBreakdown(book, book);
    if (breakdown.kind !== 'fields') throw new Error('expected a breakdown by field');
    expect(breakdown.parts.reduce((total, part) => total + part.max, 0)).toBe(100);
    expect(breakdown.score).toBe(100);
  });

  it('keeps a missing author costly, since a title alone is thin proof', () => {
    expect(score({ title: 'Dune' }, { title: 'Dune', authors: ['Frank Herbert'] })).toBe(65);
  });

  describe('different ISBNs', () => {
    const book = { title: 'Slow Burn', authors: ['Trinity Nguyen'] };

    it.each([
      ['title and author', {}],
      ['title, author and series', { seriesName: 'Heat' }],
      ['title, author and year', { publishedYear: 2025 }],
      ['everything', { seriesName: 'Heat', publishedYear: 2025 }],
    ])('takes 5 off when %s agree', (_label, extra) => {
      expect(score({ ...book, ...extra, isbn13: FILE_ISBN }, { ...book, ...extra, isbn13: OTHER_ISBN })).toBe(95);
    });

    it('keeps another edition, with its own ISBN and year, above the default filing line', () => {
      expect(score({ ...book, isbn13: FILE_ISBN, publishedYear: 2020 }, { ...book, isbn13: OTHER_ISBN, publishedYear: 2025 })).toBe(89);
    });

    it('ignores an ISBN that is not a real one', () => {
      expect(score({ ...book, isbn13: '1234567890123' }, { ...book, isbn13: OTHER_ISBN })).toBe(100);
    });

    it('never goes below zero', () => {
      expect(score({ title: 'Dune', isbn13: FILE_ISBN }, { title: 'Emma', isbn13: OTHER_ISBN })).toBe(0);
    });
  });

  describe('volume numbers', () => {
    it('takes 20 off when they disagree', () => {
      const file = { title: 'Saga: Volume 1', authors: ['Brian K. Vaughan'], seriesName: 'Saga' };
      expect(points(file, { ...file, title: 'Saga: Volume 2' })).toEqual({ title: 61, authors: 33, year: 0, series: 6, volume: -20 });
      expect(score(file, { ...file, title: 'Saga: Volume 2' })).toBe(80);
      expect(points(file, { ...file, title: 'Saga', seriesIndex: '01' })).not.toHaveProperty('volume');
    });

    it('reads a number written as a word', () => {
      expect(points({ title: 'Saga Book Two', seriesIndex: null }, { title: 'Saga', seriesIndex: '3' })).toHaveProperty('volume', -20);
      expect(points({ title: 'Saga Book Two', seriesIndex: null }, { title: 'Saga', seriesIndex: '2' })).not.toHaveProperty('volume');
    });

    it('does not compare the numbers of two different series', () => {
      const parts = points(
        { title: 'Elantris', seriesName: 'Cosmere', seriesIndex: '5' },
        { title: 'Elantris', seriesName: 'Elantris', seriesIndex: '1' },
      );
      expect(parts).not.toHaveProperty('volume');
    });

    it('accepts the number from any series the book belongs to', () => {
      const parts = points(
        { title: 'Shards', seriesName: 'Mistborn', seriesIndex: '5' },
        {
          title: 'Shards',
          seriesName: 'Mistborn',
          seriesIndex: '2',
          seriesMemberships: [
            { seriesName: 'Mistborn', seriesIndex: '2' },
            { seriesName: 'Mistborn Saga', seriesIndex: '5' },
          ],
        },
      );
      expect(parts).not.toHaveProperty('volume');
    });

    it('leaves a range of volumes alone', () => {
      for (const title of ['Saga (Books 1-3)', 'Saga (Volume 1 & 2)', 'Saga (Books 1 - 3)', 'Saga (Books 1, 2)', 'Saga (Volumes 1 and 3)']) {
        expect(points({ title }, { title: 'Saga', seriesIndex: '5' }), title).not.toHaveProperty('volume');
      }
      expect(points({ title: 'Saga', seriesIndex: '1-3' }, { title: 'Saga', seriesIndex: '2' })).not.toHaveProperty('volume');
    });

    it.each([
      ['5.10', '5.1', true],
      ['01', '1', false],
      ['1.0', '1', false],
    ])('compares %s with %s as places in a series', (file, found, differs) => {
      const parts = points({ title: 'Saga', seriesIndex: file }, { title: 'Saga', seriesIndex: found });
      expect('volume' in parts).toBe(differs);
    });
  });

  describe('volume numbers the found details leave out', () => {
    const inn = { title: 'The Wandering Inn', authors: ['pirateaba'], publishedYear: 2018, seriesIndex: null };
    const name = 'Wandering Inn_ Volume 2, The - pirate aba.epub';
    const own = { authors: ['pirate aba'], publishedYear: 2017, seriesIndex: null };

    it.each([
      ['in the title tag', { ...own, title: 'The Wandering Inn: Volume 2' }, name],
      ['in the series tags', { ...own, title: 'The Wandering Inn', seriesName: 'Wandering Inn', seriesIndex: '2' }, 'book.epub'],
      ['only in the file name', { ...own, title: 'The Wandering Inn' }, name],
      ['in the name of a file without tags', { title: null }, name],
    ])('keeps volume 2 under the filing line when its number is %s', (_where, file, fileName) => {
      const breakdown = computeConfidenceBreakdown(file, inn, fileName);
      expect(breakdown.kind === 'fields' && breakdown.parts.find((part) => part.field === 'volume')?.points).toBe(-20);
      expect(breakdown.score).toBeLessThan(85);
    });

    it('still accepts the first volume, and the right one', () => {
      expect(points({ ...own, title: 'The Wandering Inn: Volume 1' }, inn)).not.toHaveProperty('volume');
      expect(points({ ...own, title: 'The Wandering Inn' }, { ...inn, title: 'The Wandering Inn: Volume 2' }, name)).not.toHaveProperty('volume');
    });

    it('does not call a found subtitle the file has too the first volume', () => {
      const file = { ...own, title: 'The Wandering Inn: Fae and Fare', seriesName: 'The Wandering Inn', seriesIndex: '2' };
      expect(points(file, { ...inn, title: 'The Wandering Inn: Fae and Fare' })).not.toHaveProperty('volume');
      expect(points(file, { ...inn, subtitle: 'Fae and Fare' })).not.toHaveProperty('volume');
      expect(points(file, { ...inn, subtitle: 'A LitRPG Epic' })).toHaveProperty('volume', -20);
    });

    it('ignores a missing number when the found title is the book itself', () => {
      expect(
        points({ ...own, title: 'Fae and Fare', seriesName: 'The Wandering Inn', seriesIndex: '2' }, { ...inn, title: 'Fae and Fare' }),
      ).not.toHaveProperty('volume');
    });
  });

  describe('titles', () => {
    const rowling = ['J.K. Rowling'];

    it.each([
      [
        'a series and number in brackets',
        'Hard Reset (Infinity Upgrade Book 5)',
        { title: 'Hard Reset', seriesName: 'Infinity Upgrade', seriesIndex: '5' },
      ],
      ['a subtitle on one side', 'The Hobbit: There and Back Again', { title: 'The Hobbit' }],
      ['two different subtitles', 'The Hobbit: There and Back Again', { title: 'The Hobbit: Illustrated by the Author' }],
      ['an edition note', 'Dune: Deluxe Edition', { title: 'Dune', seriesName: 'Dune' }],
      [
        'the series and number in front',
        'Harry Potter - 4 - The Goblet of Fire',
        { title: 'Harry Potter and the Goblet of Fire, Book 4', seriesName: 'Harry Potter', seriesIndex: '4' },
      ],
      [
        'a series only one side puts in the title',
        'The Goblet of Fire',
        { title: 'Harry Potter and the Goblet of Fire', seriesName: 'Harry Potter' },
      ],
      ['a series before the title on both sides', 'Dune: House Atreides', { title: 'House Atreides', seriesName: 'Dune' }],
      ['an ampersand', 'Lightning & Thunder', { title: 'Lightning and Thunder' }],
    ])('sees past %s', (_label, title, fetched) => {
      const breakdown = computeConfidenceBreakdown({ title }, fetched);
      if (breakdown.kind !== 'fields') throw new Error('expected a breakdown by field');
      expect(breakdown.parts[0]).toMatchObject({ field: 'title', points: breakdown.parts[0].max });
      expect(breakdown.parts.some((part) => part.field === 'volume')).toBe(false);
    });

    it('keeps two books of one series apart', () => {
      const file = { title: 'Harry Potter - 4 - The Goblet of Fire', authors: rowling, seriesName: 'Harry Potter' };
      const found = { title: 'Harry Potter - 5 - The Order of the Phoenix', authors: rowling, seriesName: 'Harry Potter' };
      expect(points(file, found)).toEqual({ title: 0, authors: 33, year: 0, series: 6, volume: -20 });
      expect(points({ title: 'Dune: House Atreides' }, { title: 'Dune: House Harkonnen', seriesName: 'Dune' }).title).toBeLessThan(25);
      expect(points({ title: 'Dune' }, { title: 'Dune Messiah', seriesName: 'Dune' }).title).toBe(33);
    });

    it('keeps a title that holds the words of an edition note', () => {
      expect(points({ title: 'A Novel Obsession: A Thriller' }, { title: 'A Novel Obsession' }).title).toBe(65);
    });

    it('reads a very long title without slowing down', () => {
      const startedAt = performance.now();
      points({ title: `Saga (${'a'.repeat(100_000)})` }, { title: 'Saga' });
      expect(performance.now() - startedAt).toBeLessThan(500);
    });

    it('keeps a number that is the title', () => {
      expect(points({ title: '1984' }, { title: '1984' }).title).toBe(65);
      expect(points({ title: 'Catch-22' }, { title: 'Catch 22' }).title).toBe(65);
    });
  });

  describe('authors', () => {
    it.each([
      ['spaced initials', ['J. K. Rowling'], ['J.K. Rowling']],
      ['unpunctuated initials', ['J K Rowling'], ['J.K. Rowling']],
      ['several authors on one line', ['Aukes, Rachel, Chaney, J.N.'], ['Rachel Aukes', 'J.N. Chaney']],
    ])('sees past %s', (_label, own, found) => {
      expect(points({ title: 'X', authors: own }, { title: 'X', authors: found }).authors).toBe(35);
    });

    it('reads one name spaced two ways as the same author', () => {
      expect(points({ authors: ['pirate aba'] }, { authors: ['pirateaba'] })).toHaveProperty('authors', 35);
      expect(points({ authors: ['pirate abe'] }, { authors: ['pirateaba'] })).toHaveProperty('authors', 0);
    });

    it('treats a placeholder as no author', () => {
      const breakdown = computeConfidenceBreakdown({ title: 'Emma', authors: ['Unknown Author'] }, { title: 'Emma', authors: ['Jane Austen'] });
      expect(breakdown).toMatchObject({ parts: expect.arrayContaining([{ field: 'authors', points: 0, max: 35, compared: false }]) });
    });
  });

  describe('files without tags', () => {
    it('reads the title, author, year, series and number from the file name', () => {
      const parts = points(
        {},
        { title: 'King of Duels', authors: ['pirateaba'], publishedYear: 2025, seriesName: 'The Wandering Inn', seriesIndex: '16' },
        'The Wandering Inn - vol_16 - King of Duels [2025] [pirateaba] [ASIN.B0F6VVC8QX].m4b',
      );
      expect(parts).toEqual({ title: 58, authors: 32, year: 5, series: 5 });
    });

    it('scores the title when the name leaves the author off', () => {
      const parts = points(
        {},
        { title: 'Inferno', authors: ['Travis Bagwell'], seriesName: 'Awaken Online: Tarot', seriesIndex: '3' },
        'Tarot (Awaken Online Universe) Book 3 - Inferno.m4b',
      );
      expect(parts).toEqual({ title: 61, authors: 0, year: 0, series: 6 });
    });

    it('reads the number in the name when the title was only made from that name', () => {
      const found = { title: 'Saga', authors: ['Jane Smith'], seriesIndex: '2' };
      expect(points({ title: 'Saga - Jane Smith' }, found, '01. Saga - Jane Smith.pdf')).toHaveProperty('volume', -20);
      expect(points({ title: 'Saga - Jane Smith' }, found, '02. Saga - Jane Smith.pdf')).not.toHaveProperty('volume');
    });

    it('finds the title on either side of the author', () => {
      const found = { title: 'Slow Burn', authors: ['Trinity Nguyen'] };
      expect(score({}, found, 'Trinity Nguyen - Slow Burn.epub')).toBe(100);
      expect(score({}, found, 'Slow Burn - Trinity Nguyen.epub')).toBe(100);
    });

    it('does not take the wrong book of the series', () => {
      const found = { title: 'Flame', authors: ['Travis Bagwell'], seriesName: 'Awaken Online: Tarot', seriesIndex: '2' };
      expect(score({}, found, 'Tarot (Awaken Online Universe) Book 3 - Inferno.m4b')).toBe(0);
    });
  });
});
