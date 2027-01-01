import { Logger } from '@nestjs/common';

import { ProviderCallRecord, runWithProviderCallRecord } from '../../../../common/provider-cache/provider-call-context';
import { AmazonProvider } from './amazon.provider';
import { isListingOf, readListings } from './amazon-listings';

interface CardOptions {
  asin: string;
  title: string;
  details: string;
  editions: [label: string, asin: string][];
  image?: string;
  badge?: string;
  reviews?: string;
}

/** The shape of a results page saved from amazon.com on January 1, 2027. */
function card({
  asin,
  title,
  details,
  editions,
  image = 'https://m.media-amazon.com/images/I/71wthlUghyL._AC_UY218_.jpg',
  badge = '',
  reviews = '',
}: CardOptions) {
  const links = editions.map(([label, id]) => `<a class="a-link-normal a-text-bold" href="/Book/dp/${id}/ref=sr_1_1">${label}</a>`).join('');
  return `<div data-component-type="s-search-result" data-asin="${asin}">
    <a href="/Book/dp/${asin}/ref=sr_1_1"><img class="s-image" src="${image}"></a>
    <div data-cy="title-recipe">${badge}<a href="/Book/dp/${asin}/ref=sr_1_1"><h2><span>${title}</span></h2></a>
      <div class="a-row a-size-base"><div class="a-row">${details}</div></div></div>${reviews}
    <div data-cy="price-recipe">${links}</div></div>`;
}

const results = (...cards: string[]) => `<div class="s-main-slot s-result-list">${cards.join('')}</div>`;
const series = (text: string) => `<a href="/dp/B08RDVHNTB"><span>${text}</span> </a> <span> | </span>`;

const UNTITLED = card({
  asin: 'B0HTKCXS8G',
  title: 'Untitled TTMC 6: A Thursday Murder Club Mystery',
  details: `${series('Book 6 of 6: A Thursday Murder Club Mystery')}<span>by </span><a href="/e/B1">Richard Osman</a> <span> | </span><span>Sep 14, 2027</span>`,
  editions: [
    ['Kindle', 'B0HTKCXS8G'],
    ['Hardcover', 'B0HW6MCTZY'],
  ],
  image: 'https://m.media-amazon.com/images/I/01RmK+J4pJL._AC_UY218_.gif',
});
const PAPERBACK_ON_SHOW = card({
  asin: '0593653270',
  title: 'The Impossible Fortune: A Thursday Murder Club Mystery',
  details: `${series('Book 5 of 6: A Thursday Murder Club Mystery')}<span>by </span><a href="/e/B1">Richard Osman</a> <span> | </span><span>Aug 4, 2026</span>`,
  editions: [
    ['Paperback', '0593653270'],
    ['Kindle', 'B0DPLW7YFX'],
  ],
  reviews:
    '<a aria-label="4.6 out of 5 stars, rating details"><i data-cy="reviews-ratings-slot"><span class="a-icon-alt">4.6 out of 5 stars</span></i></a><a aria-label="36,326 ratings">(36.3K)</a>',
});
const TRANSLATION = card({
  asin: 'B08NWCLGCV',
  title: 'Der Donnerstagsmordclub',
  details: '<span>German Edition</span><span> | </span><span>by </span><a href="/e/B1">Richard Osman</a> <span> and </span><span>Sabine Roth</span>',
  editions: [['Kindle', 'B08NWCLGCV']],
});

describe('readListings', () => {
  it('reads the title, author, series and date of the edition on show', () => {
    expect(readListings(results(UNTITLED))).toEqual([
      {
        asin: 'B0HTKCXS8G',
        kindleAsin: 'B0HTKCXS8G',
        linkedAsins: ['B0HTKCXS8G', 'B08RDVHNTB', 'B0HW6MCTZY'],
        fullTitle: 'Untitled TTMC 6: A Thursday Murder Club Mystery',
        authors: ['Richard Osman'],
        moreAuthors: false,
        seriesName: 'A Thursday Murder Club Mystery',
        seriesIndex: '6',
        seriesTotalBooks: 6,
        publishedDate: '2027-09-14',
        coverUrl: undefined,
      },
    ]);
  });

  it('reads several authors, a missing date, and the full-size cover', () => {
    expect(readListings(results(TRANSLATION))[0]).toMatchObject({
      authors: ['Richard Osman', 'Sabine Roth'],
      publishedDate: undefined,
      coverUrl: 'https://m.media-amazon.com/images/I/71wthlUghyL.jpg',
    });
  });

  it('notices a shortened author list', () => {
    const shortened = card({ asin: 'B0BHZSC3HK', title: 'A Book', details: '<span>by Richard Osman, Gigi Scribani, et al.</span>', editions: [] });
    const [listing] = readListings(results(shortened));
    expect(listing).toMatchObject({ authors: ['Richard Osman', 'Gigi Scribani'], moreAuthors: true });
    expect(isListingOf(listing!, 'A Book', 'Someone Left Out')).toBe(true);
  });

  it('leaves out adverts', () => {
    const advert = card({
      asin: 'B085RP5KQY',
      title: 'What Sam Knew',
      details: '<span>by Steve Higgs</span>',
      editions: [],
      badge: '<span>Sponsored</span>',
    });
    expect(readListings(results(advert))).toEqual([]);
  });
});

describe('an Amazon search that only wants a release date', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function search(title: string, html: string, bookPage = '') {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string | URL) => {
        asked.push(new URL(String(url)).pathname);
        return Promise.resolve(new Response(String(url).includes('/dp/') ? bookPage : html));
      }),
    );
    const config = { amazon: { enabled: true, domain: 'amazon.com', cookie: '' } };
    const provider = new AmazonProvider({ getConfig: () => Promise.resolve(config) } as never);
    return { candidates: await provider.search({ title, author: 'Richard Osman', releaseDateOnly: true }), asked };
  }

  it('answers from the results page alone', async () => {
    const { candidates, asked } = await search('Untitled Thursday Murder Club 6', results(PAPERBACK_ON_SHOW, UNTITLED));
    expect(candidates).toEqual([expect.objectContaining({ providerId: 'B0HTKCXS8G', title: 'Untitled TTMC 6', publishedDate: '2027-09-14' })]);
    expect(asked).toEqual(['/gp/aw/s']);
  });

  it("opens the Kindle page rather than using another edition's date", async () => {
    const page =
      '<span id="productTitle">The Impossible Fortune</span><div id="rpi-attribute-book_details-publication_date"><p class="rpi-attribute-value"><span>September 30, 2025</span></p></div>';
    const { candidates, asked } = await search('The Impossible Fortune', results(PAPERBACK_ON_SHOW), page);
    expect(candidates).toEqual([expect.objectContaining({ providerId: 'B0DPLW7YFX', publishedDate: '2025-09-30' })]);
    expect(asked).toEqual(['/gp/aw/s', '/dp/B0DPLW7YFX']);
  });

  it('still lists the book, without a date, when that page comes back blank', async () => {
    const { candidates } = await search('The Impossible Fortune', results(PAPERBACK_ON_SHOW));
    expect(candidates).toEqual([expect.objectContaining({ providerId: 'B0DPLW7YFX', publishedDate: undefined })]);
  });

  it('leaves a book without a Kindle edition undated, and opens nothing', async () => {
    const printOnly = card({
      asin: '0593653297',
      title: 'A Print Only Book',
      details: '<span>by </span><a href="/e/B1">Richard Osman</a> <span> | </span><span>Jul 10, 2027</span>',
      editions: [['Hardcover', '0593653297']],
    });
    const { candidates, asked } = await search('A Print Only Book', results(printOnly));
    expect(candidates).toEqual([expect.objectContaining({ providerId: '0593653297', publishedDate: undefined })]);
    expect(asked).toEqual(['/gp/aw/s']);
  });

  it('opens nothing when no listing is the book', async () => {
    const { candidates, asked } = await search('The Last Line', results(PAPERBACK_ON_SHOW, TRANSLATION));
    expect(candidates).toEqual([]);
    expect(asked).toEqual(['/gp/aw/s']);
  });

  it('keeps its stored answers apart from a full search', () => {
    const { describeSearch } = new AmazonProvider({} as never).cache;
    expect(describeSearch({ title: 'A', author: 'B' })).toEqual({ inputs: { title: 'A', author: 'B' }, maxCandidates: null });
    expect(describeSearch({ title: 'A', author: 'B', releaseDateOnly: true })?.inputs).toEqual({ title: 'A', author: 'B', releaseDateOnly: true });
  });
});

describe('a full Amazon search while book pages come back blank', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const BOOK_PAGE = '<span id="productTitle">The Impossible Fortune</span><div id="bookDescription_feature_div">About the book</div>';
  const THIRD = card({
    asin: 'B0GM2XN7T6',
    title: 'We Chase Shadows',
    details: '<span>by Richard Osman</span>',
    editions: [['Kindle', 'B0GM2XN7T6']],
  });

  async function search(html: string, bookPage: (asin: string) => string) {
    const opened: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string | URL) => {
        const asin = /\/dp\/(\w+)/.exec(String(url))?.[1];
        if (asin) opened.push(asin);
        return Promise.resolve(new Response(asin ? bookPage(asin) : html));
      }),
    );
    const config = { amazon: { enabled: true, domain: 'amazon.com', cookie: '' } };
    const provider = new AmazonProvider({ getConfig: () => Promise.resolve(config) } as never);
    const record = new ProviderCallRecord();
    const pending = runWithProviderCallRecord(record, () => provider.search({ title: 'The Impossible Fortune', author: 'Richard Osman' }));
    await vi.runAllTimersAsync();
    return { candidates: await pending, opened, record };
  }

  it('shows what the results page says, and stops opening pages after two', async () => {
    const { candidates, opened, record } = await search(results(PAPERBACK_ON_SHOW, UNTITLED, THIRD), () => '');
    expect(opened).toEqual(['B0DPLW7YFX', 'B0HW6MCTZY']);
    expect(candidates.map((candidate) => candidate.providerId)).toEqual(['0593653270', 'B0HTKCXS8G', 'B0GM2XN7T6']);
    expect(candidates[0]).toMatchObject({
      title: 'The Impossible Fortune',
      subtitle: 'A Thursday Murder Club Mystery',
      authors: ['Richard Osman'],
      seriesName: 'A Thursday Murder Club Mystery',
      seriesIndex: '5',
      publishedDate: '2026-08-04',
      seriesTotalBooks: 6,
      coverUrl: 'https://m.media-amazon.com/images/I/71wthlUghyL.jpg',
      communityRating: 4.6,
      communityRatingCount: 36326,
      sourceUrl: 'https://www.amazon.com/dp/0593653270',
    });
    expect(candidates[1]).toMatchObject({ publishedDate: '2027-09-14', publishedYear: 2027 });
    expect(record.failureReasons).toHaveLength(1);
    expect(record.problem).toMatchObject({ reason: 'unreadable' });
  });

  it('fills in for one blank page and keeps opening the rest', async () => {
    const { candidates, opened, record } = await search(results(UNTITLED, PAPERBACK_ON_SHOW), (asin) => (asin === 'B0DPLW7YFX' ? BOOK_PAGE : ''));
    expect(opened).toEqual(['B0HW6MCTZY', 'B0DPLW7YFX']);
    expect(candidates.map((candidate) => candidate.title)).toEqual(['Untitled TTMC 6', 'The Impossible Fortune']);
    expect(record.failureReasons).toHaveLength(0);
    expect(record.degradationReasons.length).toBeGreaterThan(0);
  });
});
