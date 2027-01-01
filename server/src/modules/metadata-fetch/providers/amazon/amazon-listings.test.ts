import { Logger } from '@nestjs/common';

import { AmazonProvider } from './amazon.provider';
import { isListingOf, readListings } from './amazon-listings';

interface CardOptions {
  asin: string;
  title: string;
  details: string;
  editions: [label: string, asin: string][];
  image?: string;
  badge?: string;
}

/** The shape of a results page saved from amazon.com on January 1, 2027. */
function card({ asin, title, details, editions, image = 'https://m.media-amazon.com/images/I/71wthlUghyL._AC_UY218_.jpg', badge = '' }: CardOptions) {
  const links = editions.map(([label, id]) => `<a class="a-link-normal a-text-bold" href="/Book/dp/${id}/ref=sr_1_1">${label}</a>`).join('');
  return `<div data-component-type="s-search-result" data-asin="${asin}">
    <a href="/Book/dp/${asin}/ref=sr_1_1"><img class="s-image" src="${image}"></a>
    <div data-cy="title-recipe">${badge}<a href="/Book/dp/${asin}/ref=sr_1_1"><h2><span>${title}</span></h2></a>
      <div class="a-row a-size-base"><div class="a-row">${details}</div></div></div>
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
        fullTitle: 'Untitled TTMC 6: A Thursday Murder Club Mystery',
        authors: ['Richard Osman'],
        moreAuthors: false,
        seriesName: 'A Thursday Murder Club Mystery',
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
