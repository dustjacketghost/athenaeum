import {
  hubSearchQuery,
  hubSearchUrl,
  normalizeHubText,
  parseHubSearchPage,
  sameBook,
  toHubMatch,
  type HubSearchBook,
} from './story-guide-hub-lookup.parse';

function searchPage(data: unknown): string {
  const attribute = JSON.stringify(data).replace(/&/g, '&amp;').replace(/"/g, '&#34;');
  return `<!doctype html><html><body><div id="app" data-page="${attribute}"></div></body></html>`;
}

const finalEmpire = {
  id: 'f79wmcw6wr',
  title: 'The Final Empire',
  authors: ['Brandon Sanderson'],
  series: 'The Mistborn Saga #1',
  language: 'en',
  coverage: 100,
  guides: 1,
  confirmations: 3,
  downloads: 22,
};

function found(overrides: Partial<HubSearchBook> = {}): HubSearchBook {
  return { ...finalEmpire, ...overrides };
}

describe('parseHubSearchPage', () => {
  it('reads the books out of the page data', () => {
    const html = searchPage({ page: 'search', data: { query: 'final empire', books: [finalEmpire], total: 1 } });
    expect(parseHubSearchPage(html)).toEqual([
      {
        id: 'f79wmcw6wr',
        title: 'The Final Empire',
        authors: ['Brandon Sanderson'],
        series: 'The Mistborn Saga #1',
        language: 'en',
        coverage: 100,
        guides: 1,
        confirmations: 3,
      },
    ]);
  });

  it('decodes entities in titles', () => {
    const html = searchPage({ page: 'search', data: { books: [{ ...finalEmpire, title: 'Tom & Jerry "Live"' }] } });
    expect(parseHubSearchPage(html)?.[0]?.title).toBe('Tom & Jerry "Live"');
  });

  it('drops entries without a valid id or title and clamps numbers', () => {
    const html = searchPage({
      page: 'search',
      data: {
        books: [
          { ...finalEmpire, id: '../evil' },
          { ...finalEmpire, title: '' },
          { ...finalEmpire, coverage: 250, guides: -1 },
        ],
      },
    });
    expect(parseHubSearchPage(html)).toEqual([expect.objectContaining({ coverage: 100, guides: 0 })]);
  });

  it('returns null for a page that is not a search page', () => {
    expect(parseHubSearchPage('<html><body>Just a moment...</body></html>')).toBeNull();
    expect(parseHubSearchPage(searchPage({ page: 'home', data: {} }))).toBeNull();
    expect(parseHubSearchPage('<div id="app" data-page="{not json"></div>')).toBeNull();
  });
});

describe('sameBook', () => {
  const book = { title: 'The Final Empire', authors: ['Brandon Sanderson'], isbns: [] };

  it('accepts the same title by the same author', () => {
    expect(sameBook(book, found())).toBe(true);
  });

  it('accepts a hub title with a series note or subtitle', () => {
    expect(sameBook(book, found({ title: 'The Final Empire (Mistborn 1)' }))).toBe(true);
    expect(sameBook({ ...book, title: 'Mistborn: The Final Empire' }, found({ title: 'Mistborn' }))).toBe(true);
  });

  it('accepts a subtitle set off with an em dash', () => {
    expect(sameBook({ ...book, title: 'Mistborn\u2014The Final Empire' }, found({ title: 'Mistborn' }))).toBe(true);
    expect(
      sameBook({ title: 'Dune', authors: ['Frank Herbert'], isbns: [] }, found({ title: 'Dune\u2014Messiah', authors: ['Frank Herbert'] })),
    ).toBe(true);
  });

  it('reads name suffixes in plain and reversed credits', () => {
    const dream = { title: 'Strength to Love', authors: ['Martin Luther King, Jr.'], isbns: [] };
    expect(sameBook(dream, found({ title: 'Strength to Love', authors: ['King, Martin Luther, Jr.'] }))).toBe(true);
    expect(sameBook(dream, found({ title: 'Strength to Love', authors: ['Martin Luther King'] }))).toBe(true);
    expect(sameBook(dream, found({ title: 'Strength to Love', authors: ['Billie Jean King'] }))).toBe(false);
    expect(sameBook(dream, found({ title: 'Strength to Love', authors: ['Martin Luther King Sr.'] }))).toBe(false);
  });

  it('ignores accents, case and punctuation', () => {
    const miserables = { title: 'Les Misérables', authors: ['Victor Hugo'], isbns: [] };
    expect(sameBook(miserables, found({ title: 'les miserables', authors: ['HUGO, Victor'] }))).toBe(true);
  });

  it('rejects a different book whose title starts the same', () => {
    expect(sameBook({ title: 'Dune', authors: ['Frank Herbert'], isbns: [] }, found({ title: 'Dune Messiah', authors: ['Frank Herbert'] }))).toBe(
      false,
    );
  });

  it('rejects another author who only shares a family name', () => {
    const poems = { title: 'Collected Poems', authors: ['Ted Hughes'], isbns: [] };
    expect(sameBook(poems, found({ title: 'Collected Poems', authors: ['Langston Hughes'] }))).toBe(false);
    expect(sameBook({ ...poems, authors: ['Smith, John'] }, found({ title: 'Collected Poems', authors: ['John Brown'] }))).toBe(false);
    expect(sameBook({ ...poems, authors: ['T. Hughes'] }, found({ title: 'Collected Poems', authors: ['Ted Hughes'] }))).toBe(true);
    expect(sameBook({ ...poems, authors: ['Hughes'] }, found({ title: 'Collected Poems', authors: ['Langston Hughes'] }))).toBe(false);
    expect(sameBook({ ...poems, authors: ['John Andrew Smith'] }, found({ title: 'Collected Poems', authors: ['John Benjamin Smith'] }))).toBe(false);
    expect(sameBook({ ...poems, authors: ['John Andrew Smith'] }, found({ title: 'Collected Poems', authors: ['John A. Smith'] }))).toBe(true);
    expect(sameBook({ ...poems, authors: ['John Andrew Smith'] }, found({ title: 'Collected Poems', authors: ['John Smith'] }))).toBe(true);
    expect(
      sameBook({ ...poems, authors: ['John Andrew Benjamin Smith'] }, found({ title: 'Collected Poems', authors: ['John Benjamin Smith'] })),
    ).toBe(true);
    expect(
      sameBook({ ...poems, authors: ['John Benjamin Smith'] }, found({ title: 'Collected Poems', authors: ['John Andrew Benjamin Smith'] })),
    ).toBe(true);
    expect(sameBook({ title: 'The Odyssey', authors: ['Homer'], isbns: [] }, found({ title: 'The Odyssey', authors: ['Homer'] }))).toBe(true);
  });

  it('does not confirm a match when either side names no author', () => {
    expect(sameBook(book, found({ authors: [] }))).toBe(false);
    expect(sameBook({ ...book, authors: [] }, found())).toBe(false);
  });

  it('rejects other books by the same author', () => {
    expect(sameBook(book, found({ title: 'The Sunlit Man' }))).toBe(false);
  });

  it('rejects the same title by another author', () => {
    expect(sameBook(book, found({ authors: ['Someone Else'] }))).toBe(false);
  });

  it('does not let a short title match a longer one by a word prefix inside a word', () => {
    expect(sameBook({ title: 'It', authors: ['Stephen King'], isbns: [] }, found({ title: 'Itch', authors: ['Stephen King'] }))).toBe(false);
  });
});

describe('search helpers', () => {
  it('searches with the bare title and first author', () => {
    expect(hubSearchQuery({ title: 'Jade War (The Green Bone Saga 2)', authors: ['Fonda Lee', 'Other'], isbns: [] })).toBe('Jade War Fonda Lee');
    expect(hubSearchQuery({ title: 'Untitled', authors: [], isbns: [] })).toBe('Untitled');
  });

  it('builds hub links', () => {
    expect(hubSearchUrl('Jade War Fonda Lee')).toBe('https://guides.bookorbit.app/search?q=Jade+War+Fonda+Lee');
    expect(toHubMatch(found()).url).toBe('https://guides.bookorbit.app/books/f79wmcw6wr');
  });

  it('normalizes text', () => {
    expect(normalizeHubText('  Él — Señor   de los Anillos! ')).toBe('el senor de los anillos');
  });
});
