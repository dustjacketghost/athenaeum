import { AuthorMetadataProviderKey } from '@bookorbit/types';

import { ProviderCallRecord, runWithProviderCallRecord } from '../../../../../common/provider-cache/provider-call-context';
import { AuthorMetadataProviderError } from '../author-metadata-provider';
import { cleanWikipediaExtract, commonsImageUrl, lifeDate, WikidataAuthorMetadataProvider } from './wikidata.provider';
import type { WikidataEntity, WikidataStatement } from './wikidata.types';

const GREGORIAN = 'http://www.wikidata.org/entity/Q1985727';
const JULIAN = 'http://www.wikidata.org/entity/Q1985786';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: vi.fn().mockResolvedValue(body),
  };
}

function item(id: string, rank: WikidataStatement['rank'] = 'normal'): WikidataStatement {
  return { rank, mainsnak: { snaktype: 'value', datavalue: { type: 'wikibase-entityid', value: { id } } } };
}

function text(value: string, rank: WikidataStatement['rank'] = 'normal'): WikidataStatement {
  return { rank, mainsnak: { snaktype: 'value', datavalue: { type: 'string', value } } };
}

function time(value: string, precision: number, calendarmodel = GREGORIAN, rank: WikidataStatement['rank'] = 'normal'): WikidataStatement {
  return { rank, mainsnak: { snaktype: 'value', datavalue: { type: 'time', value: { time: value, precision, calendarmodel } } } };
}

const JANE: WikidataEntity = {
  id: 'Q100',
  labels: { en: { value: 'Jane Writer' } },
  descriptions: { en: { value: 'American fantasy novelist' } },
  sitelinks: { enwiki: { title: 'Jane Writer' } },
  claims: {
    P31: [item('Q5')],
    P106: [item('Q6625963')],
    P18: [text('Jane Writer 2019.jpg')],
    P569: [time('+1975-12-19T00:00:00Z', 11)],
    P570: [time('+2020-00-00T00:00:00Z', 9)],
    P856: [text('https://janewriter.example')],
    P136: [item('Q24925'), item('Q132311')],
    P737: [item('Q200'), item('Q201', 'deprecated')],
    P742: [text('J. W. Quill'), text('Jane Writer')],
  },
};

const FOOTBALLER: WikidataEntity = {
  id: 'Q300',
  labels: { en: { value: 'Jane Writer' } },
  claims: { P31: [item('Q5')], P106: [item('Q937857')], P18: [text('Footballer.jpg')] },
};

const BOOK_SITE_ONLY: WikidataEntity = {
  id: 'Q400',
  labels: { mul: { value: 'Jane Writer' } },
  claims: { P31: [item('Q5')], P648: [text('OL123A')] },
};

const NOVEL: WikidataEntity = {
  id: 'Q500',
  labels: { en: { value: 'Jane Writer' } },
  claims: { P31: [item('Q7725634')], P106: [item('Q36180')] },
};

type Routes = { search?: unknown; entities?: unknown; labels?: unknown; wikipedia?: unknown };

function route(routes: Routes) {
  return vi.fn((url: string) => {
    const parsed = new URL(url);
    const params = parsed.searchParams;
    if (parsed.hostname === 'en.wikipedia.org') return Promise.resolve(jsonResponse(routes.wikipedia ?? { query: { pages: [] } }));
    if (params.get('action') === 'wbsearchentities') return Promise.resolve(jsonResponse(routes.search ?? { search: [] }));
    if (params.get('props') === 'labels') return Promise.resolve(jsonResponse(routes.labels ?? { entities: {} }));
    return Promise.resolve(jsonResponse(routes.entities ?? { entities: {} }));
  });
}

async function settle<T>(run: () => Promise<T>): Promise<{ record: ProviderCallRecord; value?: T; error?: unknown }> {
  const record = new ProviderCallRecord();
  try {
    return { record, value: await runWithProviderCallRecord(record, run) };
  } catch (error) {
    return { record, error };
  }
}

describe('WikidataAuthorMetadataProvider', () => {
  let provider: WikidataAuthorMetadataProvider;

  beforeEach(() => {
    provider = new WikidataAuthorMetadataProvider();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('describes itself as an identifiable provider of every author field', () => {
    expect(provider.key).toBe(AuthorMetadataProviderKey.WIKIDATA);
    expect(provider.identifiable).toBe(true);
    expect(provider.supportedFields).toContain('penNames');
    expect(provider.supportedFields).toContain('description');
  });

  describe('search', () => {
    it('keeps only people Wikidata knows as authors, in search order', async () => {
      global.fetch = route({
        search: { search: [{ id: 'Q300' }, { id: 'Q100' }, { id: 'Q500' }, { id: 'Q400' }, { id: 'nonsense' }] },
        entities: { entities: { Q100: JANE, Q300: FOOTBALLER, Q400: BOOK_SITE_ONLY, Q500: NOVEL } },
      }) as never;

      const results = await provider.search({ name: 'Jane Writer', limit: 5 });

      expect(results.map((candidate) => candidate.providerId)).toEqual(['Q100', 'Q400']);
      expect(results[0]).toMatchObject({
        provider: AuthorMetadataProviderKey.WIKIDATA,
        name: 'Jane Writer',
        description: 'American fantasy novelist',
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Jane_Writer_2019.jpg?width=500',
        sourceUrl: 'https://www.wikidata.org/wiki/Q100',
        birthDate: '1975-12-19',
        birthYear: 1975,
        deathYear: 2020,
        website: 'https://janewriter.example',
        penNames: ['J. W. Quill'],
      });
      expect(results[0].deathDate).toBeUndefined();
      expect(results[1].name).toBe('Jane Writer');
    });

    it('reads without maxlag, which would refuse reads whenever the query service lags, and names itself', async () => {
      const fetchMock = route({ search: { search: [] } });
      global.fetch = fetchMock as never;

      await provider.search({ name: 'Jane Writer' });

      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(new URL(url).searchParams.has('maxlag')).toBe(false);
      expect((init.headers as Record<string, string>)['user-agent']).toMatch(/^BookOrbit\//);
    });

    it('marks an emptied first page as incomplete when Wikidata has more results', async () => {
      global.fetch = route({ search: { search: [{ id: 'Q300' }], 'search-continue': 16 }, entities: { entities: { Q300: FOOTBALLER } } }) as never;

      const { record, value } = await settle(() => provider.search({ name: 'Jane Writer' }));

      expect(value).toEqual([]);
      expect(record.truncated).toBe(true);
    });

    it('does not count a deprecated book-site id as proof of an author', async () => {
      const deprecated: WikidataEntity = { ...BOOK_SITE_ONLY, claims: { P31: [item('Q5')], P648: [text('OL123A', 'deprecated')] } };
      global.fetch = route({ search: { search: [{ id: 'Q400' }] }, entities: { entities: { Q400: deprecated } } }) as never;

      expect(await provider.search({ name: 'Jane Writer' })).toEqual([]);
    });

    it('returns nothing for a blank name without a request', async () => {
      global.fetch = vi.fn() as never;

      expect(await provider.search({ name: '  ' })).toEqual([]);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('treats an empty search as a clean, cacheable answer', async () => {
      global.fetch = route({ search: { search: [] } }) as never;

      const { record, value } = await settle(() => provider.search({ name: 'Nobody' }));

      expect(value).toEqual([]);
      expect(record.failureReasons).toEqual([]);
    });
  });

  describe('lookupById', () => {
    it('adds the Wikipedia introduction, genre labels and influences', async () => {
      global.fetch = route({
        entities: { entities: { Q100: JANE } },
        labels: {
          entities: {
            Q24925: { id: 'Q24925', labels: { en: { value: 'high fantasy' } } },
            Q132311: { id: 'Q132311', labels: { en: { value: 'fantasy' } } },
            Q200: { id: 'Q200', labels: { en: { value: 'Old Master' } } },
          },
        },
        wikipedia: { query: { pages: [{ title: 'Jane Writer', extract: 'Jane Writer ( ; born 1975) is a novelist.\nShe lives in Utah.' }] } },
      }) as never;

      const candidate = await provider.lookupById('q100');

      expect(candidate).toMatchObject({
        providerId: 'Q100',
        description: 'Jane Writer (born 1975) is a novelist.\n\nShe lives in Utah.\n\n(From Wikipedia)',
        genres: ['High Fantasy', 'Fantasy'],
        influences: ['Old Master'],
        penNames: ['J. W. Quill'],
      });
    });

    it('leaves the biography empty when there is no English article', async () => {
      const noArticle = { ...JANE, sitelinks: {}, claims: { ...JANE.claims, P136: [], P737: [] } };
      const fetchMock = route({ entities: { entities: { Q100: noArticle } } });
      global.fetch = fetchMock as never;

      const candidate = await provider.lookupById('Q100');

      expect(candidate?.description).toBeUndefined();
      expect(candidate?.genres).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('follows a merged item to the one it was merged into', async () => {
      global.fetch = route({ entities: { entities: { Q100: JANE } } }) as never;

      const candidate = await provider.lookupById('Q99');

      expect(candidate?.providerId).toBe('Q100');
    });

    it('returns null for an id that is not a Wikidata item, without a request', async () => {
      global.fetch = vi.fn() as never;

      expect(await provider.lookupById('12345')).toBeNull();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('returns null for a missing item', async () => {
      global.fetch = route({ entities: { entities: { Q9: { id: 'Q9', missing: '' } } } }) as never;

      expect(await provider.lookupById('Q9')).toBeNull();
    });
  });

  describe('failures', () => {
    it('reports a lagging Wikidata as a transient error with its retry delay', async () => {
      global.fetch = vi.fn().mockResolvedValue(jsonResponse({ error: { code: 'maxlag', info: 'Waiting' } }, 200, { 'retry-after': '5' })) as never;

      const { record, error } = await settle(() => provider.search({ name: 'Jane Writer' }));

      expect(error).toBeInstanceOf(AuthorMetadataProviderError);
      expect(error).toMatchObject({ transient: true, retryAfterMs: 5000, message: 'Wikidata is busy right now and asked us to try again later' });
      expect(record.failureReasons).toContain('wikidata_api_maxlag');
    });

    it('reports rate limiting as transient', async () => {
      global.fetch = vi.fn().mockResolvedValue(jsonResponse({}, 429)) as never;

      await expect(provider.search({ name: 'Jane Writer' })).rejects.toMatchObject({
        httpStatus: 429,
        transient: true,
        message: 'Wikidata asked us to slow down (too many requests)',
      });
    });

    it('fails the lookup instead of dropping genres when the label answer is malformed', async () => {
      global.fetch = route({ entities: { entities: { Q100: JANE } }, labels: {}, wikipedia: { query: { pages: [] } } }) as never;

      const { record, error } = await settle(() => provider.lookupById('Q100'));

      expect(error).toBeInstanceOf(AuthorMetadataProviderError);
      expect(record.failureReasons).toContain('wikidata_unexpected_labels_body');
    });

    it('wraps a network error as a transient provider error', async () => {
      global.fetch = vi
        .fn()
        .mockRejectedValue(new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) })) as never;

      await expect(provider.lookupById('Q100')).rejects.toMatchObject({ transient: true, message: 'Could not reach Wikidata (ECONNRESET)' });
    });
  });
});

describe('lifeDate', () => {
  it('gives a full date only for a day-precise Gregorian date', () => {
    expect(lifeDate([time('+1975-12-19T00:00:00Z', 11)])).toEqual({ date: '1975-12-19', year: 1975 });
    expect(lifeDate([time('+1564-04-26T00:00:00Z', 11, JULIAN)])).toEqual({ year: 1564 });
    expect(lifeDate([time('+1975-12-00T00:00:00Z', 10)])).toEqual({ year: 1975 });
  });

  it('keeps only the year of a day that does not exist', () => {
    expect(lifeDate([time('+2020-02-31T00:00:00Z', 11)])).toEqual({ year: 2020 });
  });

  it('drops a year too large to be a life year', () => {
    expect(lifeDate([time('+99999999999-00-00T00:00:00Z', 9)])).toEqual({});
  });

  it('keeps years before the common era as negative years', () => {
    expect(lifeDate([time('-0069-00-00T00:00:00Z', 9)])).toEqual({ year: -69 });
  });

  it('ignores decade or century precision', () => {
    expect(lifeDate([time('+1900-00-00T00:00:00Z', 7)])).toEqual({});
    expect(lifeDate([])).toEqual({});
  });

  it('prefers a preferred-rank statement over a normal one', () => {
    const entityStatements = [time('+1970-01-01T00:00:00Z', 11), time('+1971-02-02T00:00:00Z', 11, GREGORIAN, 'preferred')];
    const provider = new WikidataAuthorMetadataProvider();
    global.fetch = route({
      search: { search: [{ id: 'Q100' }] },
      entities: { entities: { Q100: { ...JANE, claims: { ...JANE.claims, P569: entityStatements } } } },
    }) as never;

    return expect(provider.search({ name: 'Jane Writer' })).resolves.toEqual([expect.objectContaining({ birthDate: '1971-02-02' })]);
  });
});

describe('helpers', () => {
  it('builds a Commons thumbnail link from a file name', () => {
    expect(commonsImageUrl('Émile Zola 1902.jpg')).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/%C3%89mile_Zola_1902.jpg?width=500');
  });

  it('drops the empty brackets plain-text extracts leave behind', () => {
    expect(cleanWikipediaExtract('Name (; born 1 May 1950) is a writer.\n\n\nMore ( ) here.')).toBe(
      'Name (born 1 May 1950) is a writer.\n\nMore here.',
    );
    expect(cleanWikipediaExtract(undefined)).toBe('');
  });
});
