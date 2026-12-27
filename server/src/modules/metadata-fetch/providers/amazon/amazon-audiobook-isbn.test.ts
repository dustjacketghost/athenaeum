import { Logger } from '@nestjs/common';
import { MetadataProviderKey } from '@bookorbit/types';
import { firstValueFrom, toArray } from 'rxjs';

import { createTestExecutor } from '../../../metadata-cache/test-helpers';
import { MetadataFetchService } from '../../metadata-fetch.service';
import type { MetadataSearchParams } from '../metadata-search-params';
import { AmazonProvider } from './amazon.provider';

const ISBN = '9781488230523';
const BOOK = { title: 'Accidental Demons', author: 'Clare Edge' };
const productPage = (title: string) =>
  `<span id="productTitle">${title}</span><div id="bylineInfo"><span class="author"><a>Clare Edge</a></span></div>`;
const resultsPage = (asins: string[]) =>
  `<div class="s-main-slot">${asins.map((asin) => `<div data-component-type="s-search-result" data-asin="${asin}"></div>`).join('')}</div>`;

/** Amazon as a fake: which ASINs each query lists, and what every product page is called. */
function amazon(listed: Record<string, string[]>, titles: Record<string, string> = {}) {
  const seen: string[] = [];
  let open = 0;
  let mostOpen = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      const query = url.searchParams.get('k');
      const asin = url.pathname.split('/').pop()!;
      seen.push(query ?? asin);
      mostOpen = Math.max(mostOpen, ++open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open--;
      if (query !== null) return new Response(resultsPage(listed[query] ?? []));
      return asin in titles ? new Response(productPage(titles[asin])) : new Response('', { status: 503 });
    }),
  );
  const provider = new AmazonProvider({ getConfig: () => Promise.resolve({ amazon: { enabled: true, domain: 'amazon.com', cookie: '' } }) } as never);
  const service = new MetadataFetchService(
    { select: () => [provider] } as never,
    { record: vi.fn(), clearOnSuccess: vi.fn() } as never,
    {} as never,
    createTestExecutor().executor,
    {} as never,
  );
  const search = async (params: MetadataSearchParams) => {
    const events = await firstValueFrom(service.search({ ...BOOK, ...params }).pipe(toArray()));
    return events.flatMap((event) => (event.kind === 'candidate' ? [event.candidate.providerId] : []));
  };
  return { seen, mostOpen: () => mostOpen, search };
}

describe('how Amazon is searched for a book with an ISBN', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const byTitleAndAuthor = 'Accidental Demons Clare Edge';

  it('asks for an audiobook by title and author and leaves the ISBN out', async () => {
    const { seen, search } = amazon({ [byTitleAndAuthor]: ['B0AAAAAAAA'] }, { B0AAAAAAAA: 'Accidental Demons' });
    expect(await search({ isbn: ISBN, isAudiobook: true })).toEqual(['B0AAAAAAAA']);
    expect(seen).toEqual([byTitleAndAuthor, 'B0AAAAAAAA']);
  });

  it('tries the ISBN of an audiobook once title and author found nothing', async () => {
    const { seen, search } = amazon({ [ISBN]: ['B0AAAAAAAA'] }, { B0AAAAAAAA: 'Accidental Demons' });
    expect(await search({ isbn: ISBN, isAudiobook: true })).toEqual(['B0AAAAAAAA']);
    expect(seen).toEqual([byTitleAndAuthor, 'Accidental Demons', ISBN, 'B0AAAAAAAA']);
  });

  it('keeps an automatic fetch from widening to the title alone', async () => {
    const { seen, search } = amazon({});
    expect(await search({ isbn: ISBN, isAudiobook: true, maxCandidatesPerProvider: 1 })).toEqual([]);
    expect(seen).toEqual([byTitleAndAuthor, ISBN]);
  });

  it('still asks for an ebook by its ISBN first', async () => {
    const { seen, search } = amazon({ [ISBN]: ['B0AAAAAAAA'] }, { B0AAAAAAAA: 'Accidental Demons' });
    expect(await search({ isbn: ISBN, isAudiobook: false })).toEqual(['B0AAAAAAAA']);
    expect(seen).toEqual([ISBN, 'B0AAAAAAAA']);
  });

  it('shares its requests with the search for the other cover, one at a time, when the stored id fails', async () => {
    const { seen, mostOpen, search } = amazon({ [byTitleAndAuthor]: ['B0AAAAAAAA'] }, { B0AAAAAAAA: 'Accidental Demons' });
    const existingProviderIds = { [MetadataProviderKey.AMAZON]: '1335006974' };
    const found = await Promise.all([
      search({ isbn: ISBN, isAudiobook: true, mediaKind: 'audiobook', existingProviderIds }),
      search({ isAudiobook: false, mediaKind: 'ebook', existingProviderIds }),
    ]);
    expect(found).toEqual([['B0AAAAAAAA'], ['B0AAAAAAAA']]);
    expect(seen).toEqual(['1335006974', byTitleAndAuthor, 'B0AAAAAAAA']);
    expect(mostOpen()).toBe(1);
  });
});
