import { Logger } from '@nestjs/common';
import { MetadataProviderKey } from '@bookorbit/types';
import { filter, firstValueFrom, map, toArray } from 'rxjs';

import { createTestExecutor } from '../../../metadata-cache/test-helpers';
import { MetadataFetchService } from '../../metadata-fetch.service';
import { AmazonProvider } from './amazon.provider';

const PRODUCT_PAGE = '<span id="productTitle">Accidental Demons</span><div id="bylineInfo"><span class="author"><a>Clare Edge</a></span></div>';
const EMPTY_RESULTS = '<div class="s-main-slot s-result-list"></div>';
const RESULTS = '<div class="s-main-slot"><div data-component-type="s-search-result" data-asin="B0CZVBN5F5"></div></div>';
const tracker = { record: vi.fn(), clearOnSuccess: vi.fn() };

function isLookup(url: string): boolean {
  return url.includes('/dp/');
}

async function searchAmazon(respond: (url: string) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string | URL) => Promise.resolve(respond(String(url)))),
  );
  const provider = new AmazonProvider({ getConfig: () => Promise.resolve({ amazon: { enabled: true, domain: 'amazon.com', cookie: '' } }) } as never);
  const service = new MetadataFetchService(
    { select: () => [provider] } as never,
    tracker as never,
    {} as never,
    createTestExecutor().executor,
    {} as never,
  );
  const params = {
    title: 'Accidental Demons',
    author: 'Clare Edge',
    isbn: '9781488230523',
    isAudiobook: true,
    existingProviderIds: { [MetadataProviderKey.AMAZON]: '1335006974' },
  };
  return firstValueFrom(
    service.search(params).pipe(
      filter((event) => event.kind !== 'run'),
      map((event) => (event.kind === 'status' ? event.status : event.candidate.providerId)),
      toArray(),
    ),
  );
}

describe('what an Amazon search says when it comes back empty', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const status = (problem: object, outcome = 'failed') => [{ provider: MetadataProviderKey.AMAZON, outcome, problem }];

  it('finds the stored id for an audiobook search', async () => {
    expect(await searchAmazon(() => new Response(PRODUCT_PAGE))).toEqual(['1335006974']);
  });

  it('reports a refusal with its status, without starting a cooldown', async () => {
    expect(await searchAmazon(() => new Response('', { status: 503 }))).toEqual(status({ reason: 'refused', httpStatus: 503 }));
    expect(tracker.record).not.toHaveBeenCalled();
  });

  it('reports a page that is neither a product nor a results page', async () => {
    expect(await searchAmazon(() => new Response('<title>Amazon.com</title><h1>Sign in</h1>'))).toEqual(
      status({ reason: 'unreadable', page: 'Amazon.com - Sign in' }),
    );
  });

  it('reports an unreadable product page even when the searches were answered', async () => {
    const respond = (url: string) => new Response(isLookup(url) ? '<h1>Something else</h1>' : EMPTY_RESULTS);
    expect(await searchAmazon(respond)).toEqual(status({ reason: 'unreadable', page: 'Something else' }));
  });

  it('reports a stored id Amazon has no page for', async () => {
    const respond = (url: string) => (isLookup(url) ? new Response('', { status: 404 }) : new Response(EMPTY_RESULTS));
    expect(await searchAmazon(respond)).toEqual(status({ reason: 'unknown_id', httpStatus: 404 }));
  });

  it('does not blame the stored id for a listed product Amazon has no page for', async () => {
    const respond = (url: string) => {
      if (url.endsWith('/dp/1335006974')) return new Response('<span id="productTitle">Unrelated Cookbook</span>');
      return isLookup(url) ? new Response('', { status: 404 }) : new Response(RESULTS);
    };
    expect(await searchAmazon(respond)).toEqual(status({ reason: 'refused', httpStatus: 404 }));
  });

  it('reports an empty page', async () => {
    expect(await searchAmazon(() => new Response(''))).toEqual(status({ reason: 'unreadable' }));
  });

  it('reports a connection that failed', async () => {
    const respond = () => {
      throw new TypeError('fetch failed');
    };
    expect(await searchAmazon(respond)).toEqual(status({ reason: 'unreachable' }));
  });

  it('names a bot check', async () => {
    expect(await searchAmazon(() => new Response('validateCaptcha'))).toEqual(status({ reason: 'bot_check' }, 'throttled'));
  });

  it('stays quiet when a later search finds the book', async () => {
    const respond = (url: string) => {
      if (url.endsWith('/dp/1335006974')) return new Response('', { status: 503 });
      return new Response(isLookup(url) ? PRODUCT_PAGE : RESULTS);
    };
    expect(await searchAmazon(respond)).toEqual(['B0CZVBN5F5']);
  });

  it('stays quiet when Amazon answered and truly had nothing', async () => {
    const respond = (url: string) => new Response(isLookup(url) ? '<span id="productTitle">Unrelated Cookbook</span>' : EMPTY_RESULTS);
    expect(await searchAmazon(respond)).toEqual([]);
  });
});
