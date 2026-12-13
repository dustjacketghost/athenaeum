import type { ProviderConfigurations } from '@bookorbit/types';

import { ProviderConfigService } from '../../../metadata-preferences/provider-config.service';
import { fetchWithThrottle } from '../../fetch-with-throttle';
import { ProviderThrottleError } from '../../provider-throttle.error';
import { AudiobookDbClient } from './audiobookdb.client';
import { sampleBook } from './audiobookdb.fixtures';
import { AudiobookDbProvider, primaryAuthor } from './audiobookdb.provider';

vi.mock('../../fetch-with-throttle', () => ({ fetchWithThrottle: vi.fn() }));
vi.mock('../provider-utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../provider-utils')>()),
  sleep: vi.fn().mockResolvedValue(undefined),
}));

const mockFetch = fetchWithThrottle as MockedFunction<typeof fetchWithThrottle>;

const baseConfig: ProviderConfigurations = {
  google: { enabled: false, apiKey: '' },
  amazon: { enabled: false, domain: 'amazon.com', cookie: '' },
  goodreads: { enabled: false },
  hardcover: { enabled: false, apiKey: '' },
  openLibrary: { enabled: false },
  itunes: { enabled: false, coverResolution: 'high' },
  audible: { enabled: false, domain: 'com' },
  audnexus: { enabled: false },
  librofm: { enabled: false },
  comicvine: { enabled: false, apiKey: '' },
  ranobedb: { enabled: false },
  kobo: { enabled: false, country: 'us', language: 'en' },
  audiobookdb: { enabled: true, apiKey: '' },
};

function makeProvider(audiobookdb = baseConfig.audiobookdb): AudiobookDbProvider {
  const providerConfig = { getConfig: vi.fn().mockResolvedValue({ ...baseConfig, audiobookdb }) };
  return new AudiobookDbProvider(new AudiobookDbClient(), providerConfig as unknown as ProviderConfigService);
}

function response(body: unknown, status = 200, setCookies: string[] = []): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { getSetCookie: () => setCookies },
    json: vi.fn().mockResolvedValue(body),
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
  } as unknown as Response;
}

type Route = (url: string, init: RequestInit | undefined) => Response | undefined;

function serve(...routes: Route[]): void {
  mockFetch.mockImplementation((url, init) => {
    for (const route of routes) {
      const res = route(String(url), init);
      if (res) return Promise.resolve(res);
    }
    return Promise.resolve(response({}, 404));
  });
}

const csrf: Route = (url) => (url.includes('/stats?csrf=1') ? response({}, 200, ['csrf_token=tok1; Path=/; SameSite=Strict']) : undefined);
const searchFinds: Route = (url) => (url.endsWith('/search') ? response([{ id: 'bk0000000001' }]) : undefined);
const books: Route = (url) => (url.includes('/books/bk0000000001') ? response(sampleBook()) : undefined);

function headersOf(call: number): Record<string, string> {
  return mockFetch.mock.calls[call][1]?.headers as Record<string, string>;
}

describe('AudiobookDbProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does nothing while switched off or for a book without audio', async () => {
    await expect(makeProvider({ enabled: false, apiKey: '' }).search({ title: 'The Quiet Orchard', isAudiobook: true })).resolves.toEqual([]);
    await expect(makeProvider().search({ title: 'The Quiet Orchard', isAudiobook: false })).resolves.toEqual([]);
    await expect(makeProvider({ enabled: false, apiKey: '' }).lookupById('rl0000000001')).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('searches anonymously with a CSRF token and returns one candidate per release', async () => {
    serve(csrf, searchFinds, books);

    const result = await makeProvider().search({ title: 'The Quiet Orchard', author: 'Mara Ellison, Theo Grant', isAudiobook: true });

    expect(result.map((candidate) => candidate.providerId)).toEqual(['rl0000000001', 'rl0000000002']);
    const searchCall = mockFetch.mock.calls.findIndex(([url]) => String(url).endsWith('/search'));
    expect(headersOf(searchCall)).toMatchObject({ 'X-CSRF-Token': 'tok1', Cookie: 'csrf_token=tok1' });
    expect(headersOf(searchCall)['X-API-Key']).toBeUndefined();
    expect(JSON.parse(String(mockFetch.mock.calls[searchCall][1]?.body))).toEqual({
      q: 'The Quiet Orchard',
      type: 'books',
      filters: { person: 'Mara Ellison', role: 'Author' },
    });
  });

  it('sends the saved key instead of a CSRF token', async () => {
    serve(searchFinds, books);

    await makeProvider({ enabled: true, apiKey: ' my-key ' }).search({ title: 'The Quiet Orchard', isAudiobook: true });

    expect(mockFetch.mock.calls.some(([url]) => String(url).includes('csrf'))).toBe(false);
    for (let call = 0; call < mockFetch.mock.calls.length; call++) {
      expect(headersOf(call)['X-API-Key']).toBe('my-key');
      expect(mockFetch.mock.calls[call][1]?.redirect).toBe('error');
    }
  });

  it('retries without the author filter when the filtered search finds nothing', async () => {
    let searches = 0;
    serve(csrf, (url) => (url.endsWith('/search') ? response(++searches === 1 ? [] : [{ id: 'bk0000000001' }]) : undefined), books);

    const result = await makeProvider().search({ title: 'The Quiet Orchard', author: 'M. Ellison', isAudiobook: true });

    expect(searches).toBe(2);
    expect(result).toHaveLength(2);
  });

  it('gets a fresh CSRF token once when the old one is refused', async () => {
    let searches = 0;
    serve(csrf, (url) => (url.endsWith('/search') ? (++searches === 1 ? response({}, 403) : response([{ id: 'bk0000000001' }])) : undefined), books);

    const result = await makeProvider().search({ title: 'The Quiet Orchard', isAudiobook: true });

    expect(searches).toBe(2);
    expect(mockFetch.mock.calls.filter(([url]) => String(url).includes('csrf')).length).toBe(2);
    expect(result).toHaveLength(2);
  });

  it('honours the per-provider cap', async () => {
    serve(csrf, searchFinds, books);

    const result = await makeProvider().search({ title: 'The Quiet Orchard', isAudiobook: true, maxCandidatesPerProvider: 1 });

    expect(result).toHaveLength(1);
  });

  it('skips short queries', async () => {
    await expect(makeProvider().search({ title: 'ab', isAudiobook: true })).resolves.toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps finished matches when the rate limit hits part way', async () => {
    serve(csrf, (url) => (url.endsWith('/search') ? response([{ id: 'bk0000000001' }, { id: 'bk0000000002' }]) : undefined), books);
    const answer = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation((url, init) =>
      String(url).includes('bk0000000002') ? Promise.reject(new ProviderThrottleError(42)) : answer(url, init),
    );

    const error = await makeProvider()
      .search({ title: 'The Quiet Orchard', isAudiobook: true })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ProviderThrottleError);
    expect((error as ProviderThrottleError).partialCandidates).toHaveLength(2);
  });

  it('looks a release up by id through its book', async () => {
    serve(
      (url) =>
        url.includes('/releases/rl0000000002')
          ? response({ id: 'rl0000000002', book: { id: 'bk0000000001' }, releaseDate: '2024-01-02' })
          : undefined,
      books,
    );

    const candidate = await makeProvider().lookupById('rl0000000002');

    expect(candidate).toMatchObject({ providerId: 'rl0000000002', narrators: ['Owen Brooks', 'Iris Moon'], publishedDate: '2024-01-02' });
  });

  it('uses a stored id instead of searching', async () => {
    serve((url) => (url.includes('/releases/rl0000000001') ? response({ id: 'rl0000000001', book: { id: 'bk0000000001' } }) : undefined), books);

    const result = await makeProvider().search({ title: 'Anything', isAudiobook: true, existingProviderIds: { audiobookdb: 'rl0000000001' } });

    expect(result.map((candidate) => candidate.providerId)).toEqual(['rl0000000001']);
    expect(mockFetch.mock.calls.some(([url]) => String(url).endsWith('/search'))).toBe(false);
  });

  it('refuses ids that are not AudiobookDB ids and answers null for unknown ones', async () => {
    serve();
    await expect(makeProvider().lookupById('../books/x')).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    await expect(makeProvider().lookupById('rl0000000404')).resolves.toBeNull();
  });

  it('treats a broken answer as no result', async () => {
    serve(csrf, (url) => (url.endsWith('/search') ? response({ not: 'a list' }) : undefined));
    await expect(makeProvider().search({ title: 'The Quiet Orchard', isAudiobook: true })).resolves.toEqual([]);
  });

  it('links stored ids to the release page', () => {
    expect(makeProvider().bookUrl('rl0000000001')).toBe('https://audiobookdb.org/releases/rl0000000001');
    expect(makeProvider().bookUrl('bad/id')).toBeUndefined();
  });
});

describe('primaryAuthor', () => {
  it('keeps the first of several authors', () => {
    expect(primaryAuthor('Mara Ellison & Theo Grant')).toBe('Mara Ellison');
    expect(primaryAuthor('Mara Ellison and Theo Grant')).toBe('Mara Ellison');
    expect(primaryAuthor(undefined)).toBeNull();
  });
});
