import type { StorygraphPendingLinkRow } from '../../db/schema';
import { StorygraphLinkRetryService } from './storygraph-link-retry.service';

const user = { id: 7, active: true };
const cookies = { sessionCookie: 's', rememberToken: 'r' };

function link(bookId: number): StorygraphPendingLinkRow {
  const savedAt = new Date('2026-12-29T12:00:00.000Z');
  return { userId: 7, bookId, storygraphBookId: `sg-${bookId}`, status: 'waiting', savedAt, lastTriedAt: savedAt };
}

type Answer = 'found' | 'missing' | 'unavailable' | 'session_expired';

function makeService(links: StorygraphPendingLinkRow[], answer: (storygraphBookId: string) => Answer = () => 'found') {
  const repository = {
    findUserIdsDue: vi.fn().mockResolvedValue([7]),
    findWaitingLinks: vi.fn().mockResolvedValue(links),
    updatePendingLink: vi.fn().mockResolvedValue(undefined),
    claimPendingLink: vi.fn().mockResolvedValue(true),
  };
  const access = {
    settle: vi.fn().mockResolvedValue(undefined),
    tryFailed: vi.fn().mockResolvedValue(undefined),
    noteSignedOut: vi.fn().mockResolvedValue(undefined),
    isRefused: vi.fn().mockResolvedValue(false),
  };
  const settings = { getStoredCookies: vi.fn().mockResolvedValue(cookies) };
  const matcher = {
    resolveManualInput: vi.fn((_userId: number, _cookies: unknown, id: string, onFailure: (failure: string) => void) => {
      const given = answer(id);
      if (given === 'unavailable' || given === 'session_expired') onFailure(given);
      return Promise.resolve(given === 'found' ? { storygraphBookId: id, title: 'T' } : null);
    }),
  };
  const sync = { applyManualLink: vi.fn().mockResolvedValue(undefined) };
  const ratings = {
    wasBlocked: vi.fn().mockReturnValue(false),
    probe: vi.fn().mockResolvedValue(null),
    readAfterLink: vi.fn().mockResolvedValue(undefined),
    resumeIfBlocked: vi.fn().mockResolvedValue(undefined),
  };
  const bookService = { verifyBookAccess: vi.fn().mockResolvedValue(undefined) };
  const users = { findByIdWithPermissions: vi.fn().mockResolvedValue(user) };
  const service = new StorygraphLinkRetryService(
    repository as never,
    access as never,
    settings as never,
    matcher as never,
    sync as never,
    ratings as never,
    bookService as never,
    users as never,
  );
  return { service, repository, access, settings, matcher, sync, ratings, bookService, users };
}

describe('StorygraphLinkRetryService', () => {
  it('links every waiting book, reads its rating and goes back to the ratings check', async () => {
    const { service, sync, ratings, access } = makeService([link(1), link(2)]);
    await service.runDue();

    expect(sync.applyManualLink.mock.calls).toEqual([
      [7, 1, 'sg-1'],
      [7, 2, 'sg-2'],
    ]);
    expect(ratings.readAfterLink.mock.calls.map((call) => call[1])).toEqual([1, 2]);
    expect(access.settle).toHaveBeenCalledWith(7);
    expect(ratings.resumeIfBlocked).toHaveBeenCalledWith(user);
  });

  it('stops at the first refusal and waits longer', async () => {
    const { service, matcher, repository, access, sync, ratings } = makeService([link(1), link(2)], () => 'unavailable');
    await service.runDue();

    expect(matcher.resolveManualInput).toHaveBeenCalledTimes(1);
    expect(repository.updatePendingLink).toHaveBeenCalledWith(link(1), { lastTriedAt: expect.any(Date) });
    expect(repository.claimPendingLink).not.toHaveBeenCalled();
    expect(sync.applyManualLink).not.toHaveBeenCalled();
    expect(access.tryFailed).toHaveBeenCalledTimes(1);
    expect(access.settle).not.toHaveBeenCalled();
    expect(ratings.resumeIfBlocked).not.toHaveBeenCalled();
  });

  it('waits for fresh cookies when the sign-in has ended', async () => {
    const { service, access } = makeService([link(1)], () => 'session_expired');
    await service.runDue();
    expect(access.noteSignedOut).toHaveBeenCalledWith(7);
    expect(access.tryFailed).not.toHaveBeenCalled();
  });

  it('marks a link StoryGraph has no book for, and carries on with the rest', async () => {
    const { service, repository, sync } = makeService([link(1), link(2)], (id) => (id === 'sg-1' ? 'missing' : 'found'));
    await service.runDue();
    expect(repository.updatePendingLink).toHaveBeenCalledWith(link(1), { status: 'not_found', lastTriedAt: expect.any(Date) });
    expect(sync.applyManualLink.mock.calls).toEqual([[7, 2, 'sg-2']]);
  });

  it('leaves the book alone when the link was cancelled or replaced during the try', async () => {
    const { service, repository, sync } = makeService([link(1)]);
    repository.claimPendingLink.mockResolvedValue(false);
    await service.runDue();
    expect(sync.applyManualLink).not.toHaveBeenCalled();
  });

  it('drops the link of a book the person can no longer open, without asking StoryGraph', async () => {
    const { service, repository, matcher, bookService } = makeService([link(1)]);
    bookService.verifyBookAccess.mockRejectedValue(new Error('no access'));
    await service.runDue();
    expect(repository.claimPendingLink).toHaveBeenCalledWith(link(1));
    expect(matcher.resolveManualInput).not.toHaveBeenCalled();
  });

  it('asks StoryGraph nothing when nothing waits for it', async () => {
    const { service, ratings, access } = makeService([]);
    await service.runDue();
    expect(ratings.probe).not.toHaveBeenCalled();
    expect(access.settle).toHaveBeenCalledWith(7);
  });

  it.each([
    [null, 'settle'],
    ['blocked', 'tryFailed'],
    ['session_expired', 'noteSignedOut'],
  ] as const)('tests the way through for a cut short ratings check: %s', async (stopped, expected) => {
    const { service, ratings, access } = makeService([]);
    ratings.wasBlocked.mockReturnValue(true);
    ratings.probe.mockResolvedValue(stopped);
    await service.runDue();
    expect(access[expected]).toHaveBeenCalledWith(7);
    expect(ratings.resumeIfBlocked).toHaveBeenCalledTimes(stopped ? 0 : 1);
  });

  it('plans nothing more for someone who disconnected, and one failure does not stop the next person', async () => {
    const { service, repository, settings, access, matcher } = makeService([link(1)]);
    repository.findUserIdsDue.mockResolvedValue([6, 7]);
    settings.getStoredCookies.mockRejectedValueOnce(new Error('database is away')).mockResolvedValueOnce(null);
    await service.runDue();
    expect(access.settle).toHaveBeenCalledTimes(1);
    expect(matcher.resolveManualInput).not.toHaveBeenCalled();
  });

  it('does not run twice at once', async () => {
    const { service, repository } = makeService([]);
    await Promise.all([service.runDue(), service.runDue()]);
    expect(repository.findUserIdsDue).toHaveBeenCalledTimes(1);
  });
});
