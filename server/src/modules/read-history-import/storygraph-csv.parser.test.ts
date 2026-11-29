import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { parseCsv, parseDatesRead, parseStorygraphExport } from './storygraph-csv.parser';

const HEADER =
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Star Rating,Review,Tags,Owned?';

function exportOf(...rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

describe('parseCsv', () => {
  it('keeps commas, doubled quotes and line breaks inside quoted fields', () => {
    expect(parseCsv('a,"b, c","say ""hi""","line\r\nbreak"\r\nx,y,z,w\n')).toEqual([
      ['a', 'b, c', 'say "hi"', 'line\r\nbreak'],
      ['x', 'y', 'z', 'w'],
    ]);
  });
});

describe('parseDatesRead', () => {
  it('reads several ranges, open starts and open ends', () => {
    expect(parseDatesRead('2021/01/02-2021/01/20, 2023/5/1-2023/5/9')).toEqual([
      { startedOn: '2021-01-02', finishedOn: '2021-01-20' },
      { startedOn: '2023-05-01', finishedOn: '2023-05-09' },
    ]);
    expect(parseDatesRead('2024/03/01-')).toEqual([{ startedOn: '2024-03-01', finishedOn: null }]);
    expect(parseDatesRead('-2024/03/09')).toEqual([{ startedOn: null, finishedOn: '2024-03-09' }]);
    expect(parseDatesRead('2024/03/09')).toEqual([{ startedOn: null, finishedOn: '2024-03-09' }]);
  });

  it('accepts dashed dates and drops impossible ones', () => {
    expect(parseDatesRead('2022-02-01-2022-02-03')).toEqual([{ startedOn: '2022-02-01', finishedOn: '2022-02-03' }]);
    expect(parseDatesRead('2022/02/30')).toEqual([]);
  });
});

describe('parseStorygraphExport', () => {
  it('maps statuses, dates, ISBNs and ratings', () => {
    const records = parseStorygraphExport(
      exportOf(
        '"Dune","Frank Herbert",,9780441013593,paperback,read,2020/01/01,2021/01/20,"2019/01/01-2019/02/01, 2021/01/02-2021/01/20",2,,,4.25,,,No',
        'Piranesi,Susanna Clarke,,storygraph-uid-123,ebook,currently-reading,2024/01/01,,2024/03/01-,0,,,,,,No',
        'Long Book,"A Author, B Author",,0441013597,audio,did-not-finish,2024/01/01,2024/04/02,2024/04/01-2024/04/02,0,,,,,,No',
        'Someday,C Author,,,,to-read,2024/01/01,,,0,,,,,,No',
      ),
    );

    expect(records).toHaveLength(4);
    expect(records[0]).toMatchObject({
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbns: ['9780441013593'],
      status: 'read',
      sourceRating: 4.25,
      reads: [
        { startedOn: '2019-01-01', finishedOn: '2019-02-01' },
        { startedOn: '2021-01-02', finishedOn: '2021-01-20' },
      ],
      progressPercent: null,
    });
    expect(records[1]).toMatchObject({ status: 'reading', isbns: [], reads: [{ startedOn: '2024-03-01', finishedOn: null }], sourceRating: null });
    expect(records[2]).toMatchObject({ status: 'abandoned', authors: ['A Author', 'B Author'], isbns: ['0441013597'] });
    expect(records[3]).toMatchObject({ status: 'want_to_read', reads: [] });
  });

  it('falls back to Last Date Read when a finished book has no dates read', () => {
    const [record] = parseStorygraphExport(exportOf('Dune,Frank Herbert,,,,read,,2022/06/05,,1,,,,,,'));
    expect(record!.reads).toEqual([{ startedOn: null, finishedOn: '2022-06-05' }]);
  });

  it('gives each book a key that stays the same across exports and stays unique within one', () => {
    const first = parseStorygraphExport(exportOf('Dune,Frank Herbert,,,,read,,,,1,,,,,,', 'Dune,Frank Herbert,,,,read,,,,1,,,,,,'));
    const second = parseStorygraphExport(exportOf('Dune,Frank Herbert,,,,read,,,,1,,,5,,,'));
    expect(first[0]!.key).toBe(second[0]!.key);
    expect(first[1]!.key).not.toBe(first[0]!.key);
  });

  it('rejects a file that is not a StoryGraph export', () => {
    expect(() => parseStorygraphExport('name,email\na,b')).toThrow(BadRequestException);
  });

  it('ignores a byte order mark', () => {
    expect(parseStorygraphExport(`\uFEFF${exportOf('Dune,Frank Herbert,,,,read,,,,1,,,,,,')}`)).toHaveLength(1);
  });
});
