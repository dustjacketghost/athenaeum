import { BadRequestException } from '@nestjs/common';

import { parseStorygraphAverageRating, StorygraphRatingsService } from './storygraph-ratings.service';
import type { StorygraphSearchFailure } from './storygraph-book-match.service';
import type { BookSyncData } from './storygraph.repository';

const user = { id: 7, isSuperuser: true, active: true, contentFilters: undefined } as never;

function book(bookId: number): BookSyncData {
  return {
    bookId,
    libraryId: 1,
    isbn13: `97800000000${bookId}`,
    isbn10: null,
    title: `Book ${bookId}`,
    authorName: 'A',
    format: 'epub',
    status: 'unread',
    progress: null,
  };
}

const page = (status: number, html = '', redirectedToSignIn = false) => ({ status, html, redirectedToSignIn });
const reviews = (rating: string) => page(200, `<div><span class="average-star-rating">${rating}</span></div>`);

function makeService(books: BookSyncData[], checks: Array<{ bookId: number; outcome: string; checkedAt: Date }> = []) {
  const repository = {
    isEnabled: vi.fn().mockResolvedValue(true),
    setEnabled: vi.fn().mockResolvedValue(undefined),
    findUserIdsToRun: vi.fn().mockResolvedValue([7]),
    findCheck: vi.fn().mockResolvedValue(undefined),
    findChecks: vi.fn((ids: number[]) => Promise.resolve(checks.filter((check) => ids.includes(check.bookId)))),
    saveCheck: vi.fn().mockResolvedValue(undefined),
    countRated: vi.fn().mockResolvedValue(0),
    findRating: vi.fn().mockResolvedValue(null),
    expireCheck: vi.fn().mockResolvedValue(undefined),
  };
  const storygraph = {
    findSettings: vi.fn().mockResolvedValue({ sessionCookie: 's', rememberToken: 'r', enabled: false }),
    userHasStorygraphSyncPermission: vi.fn().mockResolvedValue(true),
    findBookSyncDataBatch: vi.fn((_userId: number, _scope: unknown, limit: number, after?: number) =>
      Promise.resolve(books.filter((entry) => entry.bookId > (after ?? 0)).slice(0, limit)),
    ),
    findBookSyncData: vi.fn((_userId: number, bookId: number) => Promise.resolve(books.find((entry) => entry.bookId === bookId) ?? null)),
    findBookState: vi.fn().mockResolvedValue(undefined),
    upsertBookState: vi.fn().mockResolvedValue(undefined),
  };
  const client = { get: vi.fn() };
  const matcher = {
    matchBook: vi.fn<
      (
        userId: number,
        cookies: unknown,
        entry: BookSyncData,
        onSearchFailure?: (failure: StorygraphSearchFailure) => void,
      ) => Promise<{ storygraphBookId: string; matchMethod: string } | null>
    >((_userId, _cookies, entry) => Promise.resolve({ storygraphBookId: `sg-${entry.bookId}`, matchMethod: 'isbn' })),
    resolveManualInput: vi.fn(),
  };
  const bookService = { saveStorygraphRating: vi.fn().mockResolvedValue('updated') };
  const libraryService = { findAccessibleLibraryIds: vi.fn().mockResolvedValue([1]) };
  const users = { findByIdWithPermissions: vi.fn().mockResolvedValue(user) };
  const access = { refusal: vi.fn().mockResolvedValue(null) };
  const pendingLinks = {
    save: vi.fn().mockResolvedValue(false),
    discard: vi.fn().mockResolvedValue(undefined),
    forBook: vi.fn().mockResolvedValue(null),
    countWaiting: vi.fn().mockResolvedValue(0),
  };
  const service = new StorygraphRatingsService(
    repository as never,
    storygraph as never,
    client as never,
    matcher as never,
    bookService as never,
    libraryService as never,
    users as never,
    access as never,
    pendingLinks as never,
  );
  return { service, pendingLinks, repository, storygraph, client, matcher, bookService, users };
}

describe('parseStorygraphAverageRating', () => {
  it('reads the average from the community reviews page', () => {
    expect(parseStorygraphAverageRating('<span class="average-star-rating"> 4.123 </span>')).toBe(4.12);
  });

  it('gives null when the book has no average yet or the number is off the scale', () => {
    expect(parseStorygraphAverageRating('<p>No reviews yet</p>')).toBeNull();
    expect(parseStorygraphAverageRating('<span class="average-star-rating">0</span>')).toBeNull();
    expect(parseStorygraphAverageRating('<span class="average-star-rating">7.5</span>')).toBeNull();
  });
});

describe('StorygraphRatingsService', () => {
  it('reads each due book once, saves ratings and records how each look went', async () => {
    const { service, client, bookService, repository } = makeService([book(1), book(2), book(3)]);
    client.get.mockImplementation((_userId: number, _cookies: unknown, path: string) => {
      if (path === '/journal') return Promise.resolve(page(200));
      if (path.includes('sg-1')) return Promise.resolve(reviews('4.12'));
      if (path.includes('sg-2')) return Promise.resolve(page(200, '<p>No reviews</p>'));
      return Promise.resolve(page(503));
    });

    await service.start(user);
    await service.whenIdle(7);

    expect(bookService.saveStorygraphRating.mock.calls).toEqual([[1, 4.12]]);
    expect(repository.saveCheck.mock.calls.map(([row]) => [row.bookId, row.outcome])).toEqual([
      [1, 'rated'],
      [2, 'unrated'],
      [3, 'failed'],
    ]);
    const status = await service.status(7);
    expect(status.running).toBe(false);
    expect(status.run).toMatchObject({ processed: 3, rated: 1, unrated: 1, failed: 1, stoppedReason: null, cancelled: false });
  });

  it('works with StoryGraph sync switched off and skips books looked at recently', async () => {
    const { service, client, matcher } = makeService([book(1), book(2)], [{ bookId: 1, outcome: 'rated', checkedAt: new Date() }]);
    client.get.mockImplementation((_userId: number, _cookies: unknown, path: string) =>
      Promise.resolve(path === '/journal' ? page(200) : reviews('3.9')),
    );

    await service.start(user);
    await service.whenIdle(7);

    expect(matcher.matchBook.mock.calls.map((call) => (call[2] as BookSyncData).bookId)).toEqual([2]);
  });

  it('stops when a search is sent to the sign-in page, without calling the book missing', async () => {
    const { service, client, matcher, repository, bookService } = makeService([1, 2, 3].map(book));
    client.get.mockResolvedValue(page(200));
    matcher.matchBook.mockImplementation((_userId, _cookies, _entry, onSearchFailure) => {
      onSearchFailure?.('session_expired');
      return Promise.resolve(null);
    });

    await service.start(user);
    await service.whenIdle(7);

    expect(matcher.matchBook).toHaveBeenCalledTimes(1);
    expect(repository.saveCheck).not.toHaveBeenCalled();
    expect(bookService.saveStorygraphRating).not.toHaveBeenCalled();
    expect((await service.status(7)).run).toMatchObject({ stoppedReason: 'session_expired', noMatch: 0 });
  });

  it('tells a failed search from a missing book, and gives up after five failures in a row', async () => {
    const { service, client, matcher, repository, bookService } = makeService([1, 2, 3, 4, 5, 6, 7, 8].map(book));
    client.get.mockResolvedValue(page(200));
    matcher.matchBook.mockImplementation((_userId, _cookies, entry, onSearchFailure) => {
      if (entry.bookId !== 1) onSearchFailure?.('unavailable');
      return Promise.resolve(null);
    });

    await service.start(user);
    await service.whenIdle(7);

    expect(repository.saveCheck.mock.calls.map(([row]) => [row.bookId, row.outcome])).toEqual([
      [1, 'no_match'],
      [2, 'failed'],
      [3, 'failed'],
      [4, 'failed'],
      [5, 'failed'],
      [6, 'failed'],
    ]);
    expect(bookService.saveStorygraphRating).not.toHaveBeenCalled();
    expect((await service.status(7)).run).toMatchObject({ stoppedReason: 'blocked', noMatch: 1, failed: 5 });
  });

  it('uses the sign-in as it is now for every book, and stops once StoryGraph is disconnected', async () => {
    const { service, client, matcher, storygraph } = makeService([1, 2, 3].map(book));
    let settings: { sessionCookie: string; rememberToken: string } | undefined = { sessionCookie: 'first', rememberToken: 'r' };
    storygraph.findSettings.mockImplementation(() => Promise.resolve(settings));
    client.get.mockImplementation((_userId: number, _cookies: unknown, path: string) => {
      settings = path === '/journal' ? { sessionCookie: 'renewed', rememberToken: 'r' } : undefined;
      return Promise.resolve(path === '/journal' ? page(200) : reviews('4'));
    });

    await service.start(user);
    await service.whenIdle(7);

    expect(matcher.matchBook).toHaveBeenCalledTimes(1);
    expect(matcher.matchBook.mock.calls[0]![1]).toEqual({ sessionCookie: 'renewed', rememberToken: 'r' });
    expect((await service.status(7)).run).toMatchObject({ processed: 1, cancelled: true, stoppedReason: null });
  });

  it('carries on when a book is deleted while it is being looked up', async () => {
    const { service, client, repository } = makeService([book(1), book(2)]);
    client.get.mockImplementation((_userId: number, _cookies: unknown, path: string) =>
      Promise.resolve(path === '/journal' ? page(200) : reviews('4')),
    );
    repository.saveCheck.mockRejectedValueOnce(new Error('violates foreign key constraint'));

    await service.start(user);
    await service.whenIdle(7);

    expect((await service.status(7)).run).toMatchObject({ processed: 2, rated: 1, failed: 1, stoppedReason: null });
  });

  it('starts one pass when two starts arrive together', async () => {
    const { service, client } = makeService([]);
    client.get.mockResolvedValue(page(200));

    await Promise.all([service.start(user), service.start(user)]);
    await service.whenIdle(7);

    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('does not start when StoryGraph refuses the sign-in up front', async () => {
    const { service, client, matcher } = makeService([book(1)]);
    client.get.mockResolvedValue(page(403, 'Just a moment...'));

    await service.start(user);
    await service.whenIdle(7);

    expect(matcher.matchBook).not.toHaveBeenCalled();
    expect((await service.status(7)).run?.stoppedReason).toBe('blocked');
  });

  it('refuses to start before StoryGraph is connected or with ratings switched off', async () => {
    const { service, storygraph, repository } = makeService([book(1)]);
    storygraph.findSettings.mockResolvedValueOnce(undefined);
    await expect(service.start(user)).rejects.toBeInstanceOf(BadRequestException);
    repository.isEnabled.mockResolvedValueOnce(false);
    await expect(service.start(user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('runs a scheduled pass once a day for each connected person', async () => {
    const { service, client, users } = makeService([]);
    client.get.mockResolvedValue(page(200));
    const now = new Date();

    await service.runScheduled(now);
    await service.whenIdle(7);
    await service.runScheduled(new Date(now.getTime() + 60 * 60 * 1000));

    expect(users.findByIdWithPermissions).toHaveBeenCalledTimes(1);
    expect((await service.status(7)).run?.trigger).toBe('scheduled');
  });

  it('links a book to a pasted StoryGraph book and reads its rating straight away', async () => {
    const { service, client, matcher, storygraph, bookService } = makeService([book(4)]);
    matcher.resolveManualInput.mockResolvedValue({ storygraphBookId: 'picked', title: 'Book 4' });
    matcher.matchBook.mockResolvedValue({ storygraphBookId: 'picked', matchMethod: 'cached' });
    client.get.mockResolvedValue(reviews('4.5'));

    await service.linkBook(user, 4, 'https://app.thestorygraph.com/books/picked');

    expect(storygraph.upsertBookState).toHaveBeenCalledWith(
      expect.objectContaining({ bookId: 4, storygraphBookId: 'picked', matchMethod: 'manual' }),
    );
    expect(client.get).toHaveBeenCalledWith(7, expect.anything(), '/books/picked/community_reviews');
    expect(bookService.saveStorygraphRating).toHaveBeenCalledWith(4, 4.5);
  });

  it('drops the old rating when a book is pointed at another StoryGraph book that has none', async () => {
    const { service, client, matcher, storygraph, bookService } = makeService([book(4)]);
    storygraph.findBookState.mockResolvedValue({ storygraphBookId: 'wrong' });
    matcher.resolveManualInput.mockResolvedValue({ storygraphBookId: 'picked', title: 'Book 4' });
    client.get.mockResolvedValue(page(200, '<p>No reviews</p>'));

    await service.linkBook(user, 4, 'picked');

    expect(bookService.saveStorygraphRating.mock.calls).toEqual([[4, null]]);
  });

  it('drops the old rating on a refresh after the book was linked elsewhere in Settings', async () => {
    const { service, client, repository, bookService } = makeService([book(4)]);
    repository.findCheck.mockResolvedValue({ storygraphBookId: 'wrong', outcome: 'rated', checkedAt: new Date() });
    client.get.mockResolvedValue(page(200, '<p>No reviews</p>'));

    await service.refreshBook(user, 4);

    expect(bookService.saveStorygraphRating.mock.calls).toEqual([[4, null]]);
    expect(bookService.saveStorygraphRating.mock.invocationCallOrder[0]).toBeLessThan(repository.saveCheck.mock.invocationCallOrder[0]!);
  });

  it('says StoryGraph turned the request away instead of blaming the pasted link', async () => {
    const { service, matcher } = makeService([book(4)]);
    matcher.resolveManualInput.mockImplementation((_userId, _cookies, _input, onFailure) => {
      onFailure('unavailable');
      return Promise.resolve(null);
    });
    await expect(service.linkBook(user, 4, 'picked')).rejects.toThrow('turning requests away');
  });

  it('keeps a link StoryGraph would not answer about, and leaves the book as it was', async () => {
    const { service, matcher, pendingLinks, storygraph } = makeService([book(4)]);
    const waiting = { storygraphBookId: 'picked', status: 'waiting', savedAt: '2026-12-29T12:00:00.000Z' };
    matcher.resolveManualInput.mockImplementation((_userId, _cookies, _input, onFailure) => {
      onFailure('unavailable');
      return Promise.resolve(null);
    });
    pendingLinks.save.mockResolvedValue(true);
    pendingLinks.forBook.mockResolvedValue(waiting);

    expect(await service.linkBook(user, 4, 'picked')).toMatchObject({ bookId: 4, pendingLink: waiting });
    expect(pendingLinks.save).toHaveBeenCalledWith(7, 4, 'picked', 'unavailable');
    expect(storygraph.upsertBookState).not.toHaveBeenCalled();
  });

  it('has the next pass read a retried link when its rating cannot be read now', async () => {
    const { service, client, repository } = makeService([book(4)]);
    client.get.mockResolvedValue(page(403));
    await service.readAfterLink(user, 4);
    expect(repository.expireCheck).toHaveBeenCalledWith(4);
  });

  it('starts a pass StoryGraph cut short again, and no other', async () => {
    const { service, client } = makeService([]);
    await service.resumeIfBlocked(user);
    expect(client.get).not.toHaveBeenCalled();

    client.get.mockResolvedValueOnce(page(403));
    await service.start(user);
    await service.whenIdle(7);
    expect(service.wasBlocked(7)).toBe(true);

    client.get.mockResolvedValue(page(200));
    await service.resumeIfBlocked(user);
    await service.whenIdle(7);
    expect(service.wasBlocked(7)).toBe(false);
    expect((await service.status(7)).run).toMatchObject({ trigger: 'scheduled', stoppedReason: null });
  });

  it('keeps the saved rating and says so when a single refresh is turned away', async () => {
    const { service, client, repository, bookService } = makeService([book(4)]);
    client.get.mockResolvedValue(page(403));

    await expect(service.refreshBook(user, 4)).rejects.toThrow('turning requests away');
    expect(bookService.saveStorygraphRating).not.toHaveBeenCalled();
    expect(repository.saveCheck).not.toHaveBeenCalled();
  });

  it('tells the person to sign in again when a single refresh finds the sign-in expired', async () => {
    const { service, client } = makeService([book(4)]);
    client.get.mockResolvedValue(page(200, '', true));
    await expect(service.refreshBook(user, 4)).rejects.toThrow('signed you out');
  });
});
