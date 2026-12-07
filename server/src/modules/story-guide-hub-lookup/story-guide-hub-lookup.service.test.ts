import type { RequestUser } from '../../common/types/request-user';
import { Test } from '@nestjs/testing';

import { BookService } from '../book/book.service';
import { StoryGuideHubLookupRepository } from './story-guide-hub-lookup.repository';
import { StoryGuideHubLookupService } from './story-guide-hub-lookup.service';

const user = { id: 5 } as RequestUser;

function searchPage(books: unknown[]): string {
  const attribute = JSON.stringify({ page: 'search', data: { books } }).replace(/&/g, '&amp;').replace(/"/g, '&#34;');
  return `<div id="app" data-page="${attribute}"></div>`;
}

const finalEmpire = {
  id: 'f79wmcw6wr',
  title: 'The Final Empire',
  authors: ['Brandon Sanderson'],
  series: null,
  language: 'en',
  coverage: 100,
  guides: 1,
  confirmations: 3,
};
const sunlitMan = { ...finalEmpire, id: 'abcdefghij', title: 'The Sunlit Man' };

async function setup(
  book: { title: string; authors: string[]; isbns: string[] } | null = { title: 'The Final Empire', authors: ['Brandon Sanderson'], isbns: [] },
) {
  const books = { verifyBookAccess: vi.fn().mockResolvedValue(undefined) };
  const repository = { lookupBook: vi.fn().mockResolvedValue(book) };
  const moduleRef = await Test.createTestingModule({
    providers: [
      StoryGuideHubLookupService,
      { provide: StoryGuideHubLookupRepository, useValue: repository },
      { provide: BookService, useValue: books },
    ],
  }).compile();
  return { service: moduleRef.get(StoryGuideHubLookupService), books, repository };
}

function respond(...pages: string[]) {
  const fetchMock = vi.fn();
  for (const page of pages) fetchMock.mockResolvedValueOnce(new Response(page, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('StoryGuideHubLookupService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('checks the book is visible before asking the hub', async () => {
    const { service, books } = await setup();
    books.verifyBookAccess.mockRejectedValue(new Error('not found'));
    const fetchMock = respond(searchPage([finalEmpire]));
    await expect(service.lookup(1, user)).rejects.toThrow('not found');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('finds the book by title and author and leaves other books out', async () => {
    const { service } = await setup();
    const fetchMock = respond(searchPage([sunlitMan, finalEmpire]));
    const result = await service.lookup(1, user);
    expect(result.state).toBe('found');
    expect(result.matches).toEqual([expect.objectContaining({ id: 'f79wmcw6wr', url: 'https://guides.bookorbit.app/books/f79wmcw6wr' })]);
    expect(result.searchUrl).toBe('https://guides.bookorbit.app/search?q=The+Final+Empire+Brandon+Sanderson');
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://guides.bookorbit.app/search?q=The+Final+Empire+Brandon+Sanderson');
  });

  it('tries the ISBN first and trusts what it finds', async () => {
    const { service } = await setup({ title: 'Mistborn', authors: ['Brandon Sanderson'], isbns: ['9780765311788'] });
    const fetchMock = respond(searchPage([finalEmpire]));
    const result = await service.lookup(1, user);
    expect(result.matches.map((match) => match.id)).toEqual(['f79wmcw6wr']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('q=9780765311788');
  });

  it('drops an ISBN hit by another author and falls back to title and author', async () => {
    const { service } = await setup({ title: 'The Final Empire', authors: ['Brandon Sanderson'], isbns: ['9780765311788'] });
    const fetchMock = respond(searchPage([{ ...sunlitMan, authors: ['Someone Else'] }]), searchPage([finalEmpire]));
    const result = await service.lookup(1, user);
    expect(result.matches.map((match) => match.id)).toEqual(['f79wmcw6wr']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops reading and says unavailable when the page is far too large', async () => {
    const { service } = await setup();
    const page = new TextEncoder().encode(searchPage([finalEmpire]) + ' '.repeat(3 * 1024 * 1024));
    const chunk = 256 * 1024;
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= page.length) {
          controller.close();
          return;
        }
        controller.enqueue(page.slice(sent, sent + chunk));
        sent += chunk;
      },
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    await expect(service.lookup(1, user)).resolves.toMatchObject({ state: 'unavailable' });
    expect(cancel).toHaveBeenCalled();
    expect(sent).toBeLessThan(page.length);
  });

  it('falls back to title and author when the ISBN finds nothing', async () => {
    const { service } = await setup({ title: 'The Final Empire', authors: ['Brandon Sanderson'], isbns: ['9780765311788'] });
    const fetchMock = respond(searchPage([]), searchPage([finalEmpire]));
    const result = await service.lookup(1, user);
    expect(result.state).toBe('found');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('says none when the hub has nothing that fits', async () => {
    const { service } = await setup();
    respond(searchPage([sunlitMan]));
    await expect(service.lookup(1, user)).resolves.toMatchObject({ state: 'none', matches: [] });
  });

  it('says unavailable when the hub refuses or sends something else, without throwing', async () => {
    const { service } = await setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Just a moment...', { status: 403 })));
    await expect(service.lookup(1, user)).resolves.toMatchObject({ state: 'unavailable', matches: [] });

    const other = await setup({ title: 'Other', authors: [], isbns: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>challenge</html>', { status: 200 })));
    await expect(other.service.lookup(2, user)).resolves.toMatchObject({ state: 'unavailable' });

    const offline = await setup({ title: 'Offline', authors: [], isbns: [] });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(offline.service.lookup(3, user)).resolves.toMatchObject({ state: 'unavailable' });
  });

  it('remembers an answer, so opening Build again does not ask the hub again', async () => {
    const { service } = await setup();
    const fetchMock = respond(searchPage([finalEmpire]));
    await service.lookup(1, user);
    await service.lookup(1, user);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says none without asking when the book has no title', async () => {
    const { service } = await setup(null);
    const fetchMock = respond();
    await expect(service.lookup(1, user)).resolves.toMatchObject({ state: 'none' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
