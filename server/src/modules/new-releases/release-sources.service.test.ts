import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchWithThrottle } from '../metadata-fetch/fetch-with-throttle';
import type { ProviderConfigService } from '../metadata-preferences/provider-config.service';
import {
  belongsToTarget,
  mapAudibleProduct,
  mapHardcoverBook,
  pickHardcoverSeries,
  ReleaseSourcesService,
  seriesAsinOf,
  seriesMemberAsins,
} from './release-sources.service';

vi.mock('../metadata-fetch/fetch-with-throttle', () => ({ fetchWithThrottle: vi.fn() }));

describe('mapHardcoverBook', () => {
  it('reports the ebook and, when it has an audio edition, the audiobook', () => {
    const releases = mapHardcoverBook({
      id: 7,
      title: 'Next',
      release_date: '2027-03-09',
      contributions: [{ author: { name: 'Jane Writer' } }],
      book_series: [{ position: 4, series: { name: 'The Saga' } }],
      editions: [
        { reading_format_id: 4, release_date: '2027-03-09', isbn_13: '9781234567897' },
        { reading_format_id: 2, release_date: '2027-03-16', asin: 'B0AUDIO' },
      ],
    });
    expect(releases).toHaveLength(2);
    expect(releases[0]).toMatchObject({ mediaKind: 'ebook', date: '2027-03-09', seriesName: 'The Saga', seriesIndex: 4, isbn13: '9781234567897' });
    expect(releases[1]).toMatchObject({ mediaKind: 'audiobook', date: '2027-03-16', asin: 'B0AUDIO' });
  });
});

describe('belongsToTarget', () => {
  const release = mapAudibleProduct({
    asin: 'B0',
    title: 'Next',
    authors: [{ name: 'Jane Writer' }],
    release_date: '2027-03-16',
    series: [{ title: 'The Saga', sequence: '4' }],
  });

  it('matches an author follow by name, ignoring case and accents', () => {
    expect(belongsToTarget(release, { kind: 'author', name: 'jane writer', nameKey: 'janewriter', authorHint: null })).toBe(true);
    expect(belongsToTarget(release, { kind: 'author', name: 'Other', nameKey: 'other', authorHint: null })).toBe(false);
  });

  it('matches a series follow only by that series and, when known, its author', () => {
    expect(belongsToTarget(release, { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: 'Jane Writer' })).toBe(true);
    expect(belongsToTarget(release, { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: 'Someone Else' })).toBe(false);
    expect(belongsToTarget(release, { kind: 'series', name: 'Another', nameKey: 'another', authorHint: null })).toBe(false);
  });
});

describe('pickHardcoverSeries', () => {
  const mistborn = { id: 1, name: 'Mistborn', primary_books_count: 7 };
  const cosmere = { id: 2, name: 'The Cosmere', primary_books_count: 30 };

  it('prefers the series named like the followed one', () => {
    const books = [{ book_series: [{ series: cosmere }, { series: mistborn }] }];
    expect(pickHardcoverSeries(books, 'thecosmere')).toBe(2);
  });

  it('otherwise takes the series most of the books share', () => {
    const books = [
      { book_series: [{ series: mistborn }, { series: cosmere }] },
      { book_series: [{ series: { id: 3, name: 'Elantris', primary_books_count: 1 } }, { series: cosmere }] },
    ];
    expect(pickHardcoverSeries(books, 'cosmerebooks')).toBe(2);
  });

  it('breaks a tie with the main series Hardcover shows, then the smaller series', () => {
    const shared = [{ series: cosmere }, { series: mistborn }];
    expect(pickHardcoverSeries([{ featured_book_series: { series: { id: 2 } }, book_series: shared }], 'mistbornsaga')).toBe(2);
    expect(pickHardcoverSeries([{ book_series: shared }], 'mistbornsaga')).toBe(1);
  });

  it('finds nothing when the books are in no series there', () => {
    expect(pickHardcoverSeries([{ book_series: [] }], 'thesaga')).toBeNull();
    expect(pickHardcoverSeries([], 'thesaga')).toBeNull();
  });
});

describe('seriesAsinOf and seriesMemberAsins', () => {
  it('finds the series id from the series list or the parent relationship', () => {
    expect(seriesAsinOf({ series: [{ asin: 'BSERIES', title: 'The Saga' }] })).toBe('BSERIES');
    expect(seriesAsinOf({ relationships: [{ asin: 'BPARENT', relationship_to_product: 'parent', relationship_type: 'series' }] })).toBe('BPARENT');
    expect(seriesAsinOf({ relationships: [{ asin: 'BCHILD', relationship_to_product: 'child', relationship_type: 'series' }] })).toBeNull();
  });

  it('picks the series named like the one looked for when a book is in several', () => {
    const product = {
      series: [
        { asin: 'S_WORLD', title: 'The Wider World' },
        { asin: 'S_SAGA', title: 'The Saga' },
      ],
    };
    expect(seriesAsinOf(product, 'thesaga')).toBe('S_SAGA');
    expect(seriesAsinOf(product, 'anothername')).toBe('S_WORLD');
  });

  it('lists the books of a series, last in reading order first', () => {
    expect(
      seriesMemberAsins({
        relationships: [
          { asin: 'B1', relationship_to_product: 'child', sort: '1' },
          { asin: 'B3', relationship_to_product: 'child', sort: '3' },
          { asin: 'B2', relationship_to_product: 'child', sequence: '2' },
          { asin: 'BUP', relationship_to_product: 'parent' },
        ],
      }),
    ).toEqual(['B3', 'B2', 'B1']);
  });
});

describe('ReleaseSourcesService Audible series lookup', () => {
  const fetchMock = vi.mocked(fetchWithThrottle);
  const config = {
    hardcover: { enabled: false, apiKey: '' },
    audible: { enabled: true },
    google: { enabled: false, apiKey: '' },
  };

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }

  function service(): ReleaseSourcesService {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const sources = new ReleaseSourcesService({ getConfig: () => Promise.resolve(config) } as unknown as ProviderConfigService);
    sources.setPaceForTesting(0);
    return sources;
  }

  afterEach(() => fetchMock.mockReset());

  it('finds a series by the Audible id of a book in the library, whatever the series is called there', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ product: { asin: 'B0OWNED', series: [{ asin: 'BSERIES', title: 'Saga, The' }] } }))
      .mockResolvedValueOnce(json({ product: { relationships: [{ asin: 'B0NEXT', relationship_to_product: 'child', sort: '5' }] } }))
      .mockResolvedValueOnce(
        json({
          products: [
            {
              asin: 'B0NEXT',
              title: 'Next',
              authors: [{ name: 'Jane Writer' }],
              release_date: '2027-03-16',
              series: [
                { asin: 'BOTHER', title: 'Omnibus', sequence: '1' },
                { asin: 'BSERIES', title: 'Saga, The', sequence: '5' },
              ],
            },
          ],
        }),
      );

    const { releases } = await service().lookup(
      { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: null, audibleAsins: ['B0OWNED'] },
      '2026-11-13',
    );

    expect(releases).toEqual([expect.objectContaining({ asin: 'B0NEXT', seriesName: 'The Saga', seriesIndex: 5, date: '2027-03-16' })]);
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('asins=B0NEXT');
  });

  it('falls back to a search by name when Audible has no series for the library books', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ product: { asin: 'B0OWNED' } }))
      .mockResolvedValueOnce(
        json({ products: [{ asin: 'B0S', title: 'Found', authors: [{ name: 'Jane Writer' }], series: [{ title: 'The Saga', sequence: '2' }] }] }),
      );

    const { releases } = await service().lookup(
      { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: null, audibleAsins: ['B0OWNED'] },
      '2026-11-13',
    );

    expect(releases).toEqual([expect.objectContaining({ asin: 'B0S' })]);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('keywords=The+Saga');
  });
});

describe('ReleaseSourcesService series lookup', () => {
  const fetchMock = vi.mocked(fetchWithThrottle);

  afterEach(() => fetchMock.mockReset());

  it('asks Hardcover for every book of the series, not only the ones still to come', async () => {
    const sources = new ReleaseSourcesService({
      getConfig: () =>
        Promise.resolve({ hardcover: { enabled: true, apiKey: 'key' }, audible: { enabled: false }, google: { enabled: true, apiKey: 'key' } }),
    } as unknown as ProviderConfigService);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 1,
                title: 'Book One',
                release_date: '2024-02-01',
                contributions: [{ author: { name: 'Jane Writer' } }],
                book_series: [{ position: 1, series: { name: 'The Saga' } }],
                editions: [{ reading_format_id: 4, release_date: '2024-02-01' }],
              },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    const { releases, attempted } = await sources.lookupSeries({ kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: 'Jane Writer' });

    expect(attempted).toBe(1);
    expect(releases).toEqual([expect.objectContaining({ title: 'Book One', date: '2024-02-01' })]);
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as { variables: { where: Record<string, unknown> } };
    expect(body.variables.where.release_date).toBeUndefined();
    expect(body.variables.where.book_series).toEqual({ series: { name: { _eq: 'The Saga' } }, compilation: { _eq: false } });
  });
});

describe('ReleaseSourcesService Hardcover series lookup', () => {
  const fetchMock = vi.mocked(fetchWithThrottle);
  const config = {
    hardcover: { enabled: true, apiKey: 'key' },
    audible: { enabled: false },
    google: { enabled: false, apiKey: '' },
  };

  function json(body: unknown): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  function sentWhere(call: number): Record<string, unknown> {
    return (JSON.parse((fetchMock.mock.calls[call]?.[1] as RequestInit).body as string) as { variables: { where: Record<string, unknown> } })
      .variables.where;
  }

  function service(): ReleaseSourcesService {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const sources = new ReleaseSourcesService({ getConfig: () => Promise.resolve(config) } as unknown as ProviderConfigService);
    sources.setPaceForTesting(0);
    return sources;
  }

  afterEach(() => fetchMock.mockReset());

  it('finds a series by the Hardcover id of a book in the library, whatever the series is called there', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ data: { books: [{ book_series: [{ series: { id: 42, name: 'Saga', primary_books_count: 4 } }] }] } }))
      .mockResolvedValueOnce(
        json({
          data: {
            books: [
              {
                id: 9,
                title: 'Next',
                release_date: '2027-03-09',
                contributions: [{ author: { name: 'J. Writer' } }],
                book_series: [
                  { position: 1, series: { id: 7, name: 'Omnibus' } },
                  { position: 5, series: { id: 42, name: 'Saga' } },
                ],
                editions: [{ reading_format_id: 4, release_date: '2027-03-09' }],
              },
            ],
          },
        }),
      );

    const { releases } = await service().lookup(
      { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: 'Jane Writer', hardcoverIds: ['the-first-book', '123'] },
      '2026-11-13',
    );

    expect(releases).toEqual([expect.objectContaining({ title: 'Next', seriesName: 'The Saga', seriesIndex: 5, date: '2027-03-09' })]);
    expect(sentWhere(0)).toEqual({ _or: [{ slug: { _in: ['the-first-book'] } }, { id: { _in: [123] } }] });
    expect(sentWhere(1)).toEqual({
      canonical_id: { _is_null: true },
      book_series: { series: { id: { _eq: 42 } }, compilation: { _eq: false } },
      release_date: { _gt: '2026-11-13' },
    });
  });

  it('falls back to a search by name when Hardcover has no series for the library books', async () => {
    fetchMock.mockResolvedValueOnce(json({ data: { books: [] } })).mockResolvedValueOnce(json({ data: { books: [] } }));

    await service().lookup(
      { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: null, hardcoverIds: ['the-first-book'] },
      '2026-11-13',
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentWhere(1).book_series).toEqual({ series: { name: { _eq: 'The Saga' } }, compilation: { _eq: false } });
  });
});

describe('ReleaseSourcesService details', () => {
  const fetchMock = vi.mocked(fetchWithThrottle);

  afterEach(() => fetchMock.mockReset());

  function service(overrides: object = {}): ReleaseSourcesService {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    return new ReleaseSourcesService({
      getConfig: () =>
        Promise.resolve({
          hardcover: { enabled: true, apiKey: 'key' },
          audible: { enabled: true },
          google: { enabled: true, apiKey: 'key' },
          ...overrides,
        }),
    } as unknown as ProviderConfigService);
  }

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }

  it('takes the full summary, narrators and length from Audible and asks no other site', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        product: {
          asin: 'B0',
          title: 'Next',
          publisher_summary: '<p>All of <b>it</b>.</p>',
          merchandising_summary: 'All...',
          narrators: [{ name: 'Nia Reader' }],
          runtime_length_min: 90,
        },
      }),
    );
    const { details, failed } = await service().details({ audible: 'B0', hardcover: 'next' });
    expect(failed).toBe(false);
    expect(details).toMatchObject({ narrators: ['Nia Reader'], durationSeconds: 5400 });
    expect(details.description).toContain('All of');
    expect(details.description).not.toContain('...');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('moves on to the next site when one fails, and says so', async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ data: { books: [{ description: '<p>From Hardcover<script>x()</script></p>' }] } }));
    const { details, failed } = await service().details({ audible: 'B0', hardcover: 'next', google: 'g1' });
    expect(failed).toBe(true);
    expect(details.description).toContain('From Hardcover');
    expect(details.description).not.toContain('script');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks nobody about a book no enabled site knows', async () => {
    const off = service({ audible: { enabled: false }, google: { enabled: true, apiKey: '' } });
    await expect(off.details({ audible: 'B0', google: 'g1' })).resolves.toEqual({
      details: { description: null, narrators: [], durationSeconds: null },
      failed: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
