import { AuthorMetadataProviderKey } from '@bookorbit/types';

import { ProviderCallRecord, runWithProviderCallRecord } from '../../../../../common/provider-cache/provider-call-context';
import { ProviderConfigService } from '../../../../metadata-preferences/provider-config.service';
import { AuthorMetadataProviderError } from '../author-metadata-provider';
import { HardcoverAuthorMetadataProvider } from './hardcover.provider';

function configService(hardcover: { enabled: boolean; apiKey: string }): ProviderConfigService {
  return { getConfig: vi.fn().mockResolvedValue({ hardcover }) } as unknown as ProviderConfigService;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const LE_GUIN_ROW = {
  id: 80626,
  name: 'Ursula K. Le Guin',
  slug: 'ursula-k-le-guin',
  bio: 'Ursula K. Le Guin   wrote novels.\r\n\r\n\r\n\r\nShe also wrote poetry.',
  born_date: '1929-10-21',
  born_year: 1929,
  death_date: '2018-01-22',
  death_year: null,
  image: { url: 'https://assets.hardcover.app/authors/80626.jpg' },
};

describe('HardcoverAuthorMetadataProvider', () => {
  let provider: HardcoverAuthorMetadataProvider;

  beforeEach(() => {
    provider = new HardcoverAuthorMetadataProvider(configService({ enabled: true, apiKey: 'secret' }));
    vi.spyOn(provider as any, 'sleep').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('searches author names only and maps hits to slug-keyed candidates', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      json({
        data: {
          search: {
            results: {
              hits: [
                {
                  document: {
                    id: '80626',
                    name: 'Ursula K. Le Guin',
                    slug: 'ursula-k-le-guin',
                    image: { url: 'https://assets.hardcover.app/a.jpg' },
                  },
                },
                { document: { id: '80626', name: 'Ursula K. Le Guin', slug: 'ursula-k-le-guin' } },
                { document: { id: '9', name: 'Ursula Le Guin', slug: 'ursula-le-guin' } },
              ],
            },
          },
        },
      }),
    );

    const results = await provider.search({ name: 'Ursula K. Le Guin', limit: 5 });

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(url).toBe('https://api.hardcover.app/v1/graphql');
    expect(init.headers.authorization).toBe('Bearer secret');
    const body = JSON.parse(init.body as string);
    expect(body.query).toContain('query_type: "Author"');
    expect(body.query).toContain('fields: "name,name_personal,alternate_names"');
    expect(body.variables).toEqual({ q: 'Ursula K. Le Guin', limit: 5 });
    expect(results).toEqual([
      {
        provider: AuthorMetadataProviderKey.HARDCOVER,
        providerId: 'ursula-k-le-guin',
        name: 'Ursula K. Le Guin',
        imageUrl: 'https://assets.hardcover.app/a.jpg',
        sourceUrl: 'https://hardcover.app/authors/ursula-k-le-guin',
      },
      {
        provider: AuthorMetadataProviderKey.HARDCOVER,
        providerId: 'ursula-le-guin',
        name: 'Ursula Le Guin',
        imageUrl: undefined,
        sourceUrl: 'https://hardcover.app/authors/ursula-le-guin',
      },
    ]);
  });

  it('looks an author up by slug into a full candidate', async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ data: { authors: [LE_GUIN_ROW] } }));

    const candidate = await provider.lookupById(' Ursula-K-Le-Guin ');

    const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![1].body as string);
    expect(body.variables).toEqual({ slug: 'ursula-k-le-guin' });
    expect(candidate).toEqual({
      provider: AuthorMetadataProviderKey.HARDCOVER,
      providerId: 'ursula-k-le-guin',
      name: 'Ursula K. Le Guin',
      description: 'Ursula K. Le Guin wrote novels.\n\nShe also wrote poetry.',
      imageUrl: 'https://assets.hardcover.app/authors/80626.jpg',
      sourceUrl: 'https://hardcover.app/authors/ursula-k-le-guin',
      birthDate: '1929-10-21',
      birthYear: 1929,
      deathDate: '2018-01-22',
      deathYear: 2018,
    });
  });

  it('answers null for an unknown slug', async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ data: { authors: [] } }));

    expect(await provider.lookupById('nobody')).toBeNull();
  });

  it('never sends a malformed id', async () => {
    global.fetch = vi.fn();

    expect(await provider.lookupById('../me')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'disabled', hardcover: { enabled: false, apiKey: 'secret' } },
    { name: 'missing a key', hardcover: { enabled: true, apiKey: '  ' } },
  ])('does no network work while Hardcover is $name', async ({ hardcover }) => {
    const off = new HardcoverAuthorMetadataProvider(configService(hardcover));
    global.fetch = vi.fn();

    expect(await off.search({ name: 'Ursula K. Le Guin' })).toEqual([]);
    expect(await off.lookupById('ursula-k-le-guin')).toBeNull();
    await expect(off.cache.context()).resolves.toMatchObject({ available: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('surfaces a rate limit as a transient error carrying retryAfterMs', async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '20' } }));

    await expect(provider.lookupById('ursula-k-le-guin')).rejects.toMatchObject({
      name: 'AuthorMetadataProviderError',
      httpStatus: 429,
      retryAfterMs: 20_000,
      transient: true,
    });
  });

  it('treats a GraphQL error body as a failed, uncacheable answer', async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ errors: [{ message: 'field not found' }] }));
    const record = new ProviderCallRecord();

    await expect(runWithProviderCallRecord(record, () => provider.search({ name: 'Jane Doe' }))).rejects.toBeInstanceOf(AuthorMetadataProviderError);
    expect(record.failureReasons).toContain('hardcover_author_graphql_error');
  });

  it('marks a search answer without hits as failed', async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ data: { search: { results: null } } }));
    const record = new ProviderCallRecord();

    await expect(runWithProviderCallRecord(record, () => provider.search({ name: 'Jane Doe' }))).resolves.toEqual([]);
    expect(record.failureReasons).toContain('hardcover_author_search_without_hits');
  });

  it('spaces requests out to stay inside the shared rate limit', async () => {
    const sleep = vi.spyOn(provider as any, 'sleep').mockResolvedValue(undefined);
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    global.fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ data: { authors: [] } })));

    await Promise.all([provider.lookupById('a'), provider.lookupById('b'), provider.lookupById('c')]);

    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1_500, 3_000]);
  });

  it('needs a single clear name match before it matches automatically', () => {
    expect(provider.autoMatchNeedsUniqueName).toBe(true);
  });
});
