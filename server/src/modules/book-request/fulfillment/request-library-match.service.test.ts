import { describe, expect, it, vi } from 'vitest';

import {
  findLibraryMatch,
  LIBRARY_MATCH_STATUSES,
  libraryMatchIdentity,
  matchByTitleAndAuthor,
  RequestLibraryMatchService,
} from './request-library-match.service';

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    userId: 1,
    mediaKind: 'ebook',
    status: 'approved',
    title: 'Cash Hooper Saves a Life',
    subtitle: null,
    authors: ['Lisa Henry', 'Sarah Honey'],
    isbn10: null,
    isbn13: null,
    metadataSources: [],
    companionRequestId: null,
    ...overrides,
  } as never;
}

function owned(byIsbn13: Record<string, number> = {}, byTitle: Record<string, Array<{ bookId: number; authorNames: string[] }>> = {}) {
  return { byIsbn13: new Map(Object.entries(byIsbn13)), byTitle: new Map(Object.entries(byTitle)) };
}

describe('libraryMatchIdentity', () => {
  it('collects every ISBN13 the request carries, including converted ISBN10s and metadata sources', () => {
    const identity = libraryMatchIdentity(
      request({
        isbn13: '978-0-441-17271-9',
        metadataSources: [{ providerKey: 'hardcover', providerId: '1', isbn10: '0441013597', isbn13: null }],
      }),
    );
    expect(identity.isbn13s).toEqual(expect.arrayContaining(['9780441172719', '9780441013593']));
  });

  it('probes the bare title and the title with its subtitle', () => {
    expect(libraryMatchIdentity(request({ title: 'Dune', subtitle: 'Deluxe Edition' })).lowerTitles).toEqual(['dune', 'dune: deluxe edition']);
  });
});

describe('matchByTitleAndAuthor', () => {
  it('accepts a title match when any requested author is on the book, ignoring case and punctuation', () => {
    expect(matchByTitleAndAuthor([{ bookId: 5, authorNames: ['SARAH HONEY'] }], ['Lisa Henry', 'Sarah Honey'])).toBe(5);
  });

  it('refuses a title match by a different author', () => {
    expect(matchByTitleAndAuthor([{ bookId: 5, authorNames: ['Stephen King'] }], ['Lisa Henry'])).toBeNull();
  });

  it('never matches on title alone when the request names no author', () => {
    expect(matchByTitleAndAuthor([{ bookId: 5, authorNames: ['Anyone'] }], [])).toBeNull();
  });
});

describe('findLibraryMatch', () => {
  it('prefers an ISBN match', () => {
    const row = request({ isbn13: '9780441172719' });
    expect(
      findLibraryMatch(
        row,
        libraryMatchIdentity(row),
        owned({ '9780441172719': 7 }, { 'cash hooper saves a life': [{ bookId: 8, authorNames: ['Lisa Henry'] }] }),
      ),
    ).toBe(7);
  });

  it('falls back to title and author', () => {
    const row = request();
    expect(
      findLibraryMatch(row, libraryMatchIdentity(row), owned({}, { 'cash hooper saves a life': [{ bookId: 8, authorNames: ['Lisa Henry'] }] })),
    ).toBe(8);
  });
});

function makeService(page: unknown[], ownedLookup = owned(), updated: unknown = { id: 10, companionRequestId: null }) {
  const repo = {
    findOpenForLibraryMatch: vi.fn().mockResolvedValueOnce(page).mockResolvedValue([]),
    findOwnedMatches: vi.fn().mockResolvedValue(ownedLookup),
    updateIf: vi.fn().mockResolvedValue(updated),
  };
  const downloads = { failInFlightForRequest: vi.fn().mockResolvedValue(0) };
  const scope = { visibleIdsOrAllForUserId: vi.fn().mockResolvedValue([3]) };
  const notifier = { notifyBookAvailable: vi.fn().mockResolvedValue(undefined) };
  const companions = { handOn: vi.fn().mockResolvedValue(false) };
  const gateway = { emitChanged: vi.fn() };
  const service = new RequestLibraryMatchService(
    repo as never,
    downloads as never,
    scope as never,
    notifier as never,
    companions as never,
    gateway as never,
  );
  return { service, repo, scope, notifier, companions, gateway };
}

describe('RequestLibraryMatchService.sweep', () => {
  it("closes a waiting request against the matching book in the requester's libraries and tells the requester", async () => {
    const { service, repo, scope, notifier, companions } = makeService(
      [request()],
      owned({}, { 'cash hooper saves a life': [{ bookId: 8, authorNames: ['Lisa Henry'] }] }),
    );

    await expect(service.sweep()).resolves.toBe(1);

    expect(repo.findOpenForLibraryMatch).toHaveBeenCalledWith(LIBRARY_MATCH_STATUSES, 200, 0);
    expect(scope.visibleIdsOrAllForUserId).toHaveBeenCalledWith(1);
    expect(repo.findOwnedMatches).toHaveBeenCalledWith([], ['cash hooper saves a life'], [3], 'ebook');
    expect(repo.updateIf).toHaveBeenCalledWith(10, LIBRARY_MATCH_STATUSES, expect.objectContaining({ status: 'available', matchedBookId: 8 }));
    expect(notifier.notifyBookAvailable).toHaveBeenCalledWith(10, 8, expect.objectContaining({ title: 'Your requested book is available' }));
    expect(companions.handOn).toHaveBeenCalled();
  });

  it('leaves a request open when nothing in the library matches', async () => {
    const { service, repo, notifier } = makeService([request()]);

    await expect(service.sweep()).resolves.toBe(0);

    expect(repo.updateIf).not.toHaveBeenCalled();
    expect(notifier.notifyBookAvailable).not.toHaveBeenCalled();
  });

  it('does not notify when the request moved on before it could be closed', async () => {
    const { service, repo, notifier } = makeService(
      [request()],
      owned({}, { 'cash hooper saves a life': [{ bookId: 8, authorNames: ['Lisa Henry'] }] }),
    );
    repo.updateIf.mockResolvedValue(undefined);

    await expect(service.sweep()).resolves.toBe(0);
    expect(notifier.notifyBookAvailable).not.toHaveBeenCalled();
  });

  it('skips requesters who can see no libraries', async () => {
    const { service, repo, scope } = makeService([request()]);
    scope.visibleIdsOrAllForUserId.mockResolvedValue([]);

    await service.sweep();
    expect(repo.findOwnedMatches).not.toHaveBeenCalled();
  });

  it('never looks at requests the download pipeline is handling', () => {
    expect(LIBRARY_MATCH_STATUSES).not.toEqual(expect.arrayContaining(['grabbed']));
    for (const status of ['grabbed', 'downloading', 'importing', 'needs_review', 'available']) expect(LIBRARY_MATCH_STATUSES).not.toContain(status);
  });
});
