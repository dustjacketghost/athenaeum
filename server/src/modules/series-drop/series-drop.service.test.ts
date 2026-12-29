import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED, AchievementEventsService } from '../achievement/achievement-events.service';
import { SeriesDropService } from './series-drop.service';

const user = { id: 7, isSuperuser: false } as RequestUser;
const follow = { name: 'The Saga', authorHint: null, autoRequest: true, hardcoverIds: [], audibleAsins: [] };

describe('SeriesDropService', () => {
  const repository = {
    findTarget: vi.fn(),
    findPast: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    saveFollow: vi.fn(),
    findCandidates: vi.fn(),
    claim: vi.fn(),
    release: vi.fn(),
    findLeft: vi.fn(),
    handOverFollow: vi.fn(),
    findMarked: vi.fn(),
    findSeriesName: vi.fn(),
    remove: vi.fn(),
  };
  const books = { verifyBookAccess: vi.fn() };
  const libraries = { findAccessibleLibraryIds: vi.fn() };
  const statuses = { bulkSetManual: vi.fn() };
  const releases = { dropSeries: vi.fn(), undropSeries: vi.fn() };
  const settings = { getValues: vi.fn(), setValue: vi.fn() };
  let events: AchievementEventsService;
  let service: SeriesDropService;

  beforeEach(() => {
    vi.resetAllMocks();
    events = new AchievementEventsService();
    service = new SeriesDropService(
      repository as never,
      books as never,
      libraries as never,
      statuses as never,
      releases as never,
      events,
      settings as never,
    );
    service.onModuleInit();
    repository.findTarget.mockResolvedValue({ seriesId: 5, seriesName: 'The Saga' });
    repository.create.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5 });
    repository.claim.mockImplementation((rows: unknown[]) => Promise.resolve(rows));
    repository.findLeft.mockResolvedValue([]);
    repository.findPast.mockResolvedValue([]);
    settings.getValues.mockResolvedValue(new Map([['series_drop_past_done', 'true']]));
    repository.findCandidates.mockResolvedValue([]);
    repository.handOverFollow.mockResolvedValue(false);
    libraries.findAccessibleLibraryIds.mockResolvedValue([2]);
    releases.dropSeries.mockResolvedValue({ follow: null, wasUnfollowed: false });
  });

  it('marks the later books and reports the unfollow', async () => {
    releases.dropSeries.mockResolvedValue({ follow, wasUnfollowed: false });
    repository.findCandidates.mockResolvedValue([
      { dropId: 1, userId: 7, bookId: 10, previousStatus: 'unread' },
      { dropId: 1, userId: 7, bookId: 11, previousStatus: 'want_to_read' },
    ]);
    await expect(service.drop(3, user)).resolves.toEqual({ seriesName: 'The Saga', markedBookIds: [10, 11], unfollowed: true });
    expect(repository.saveFollow).toHaveBeenCalledWith(1, follow, false);
    expect(statuses.bulkSetManual).toHaveBeenCalledWith(7, [10, 11], 'not_interested');
  });

  it('changes nothing without a series or when it was dropped already', async () => {
    repository.findTarget.mockResolvedValueOnce(null);
    await expect(service.drop(3, user)).resolves.toEqual({ seriesName: null, markedBookIds: [], unfollowed: false });
    repository.create.mockResolvedValueOnce(null);
    await expect(service.drop(3, user)).resolves.toMatchObject({ markedBookIds: [] });
    expect(releases.dropSeries).not.toHaveBeenCalled();
  });

  it('checks the book is visible first', async () => {
    books.verifyBookAccess.mockRejectedValue(new Error('hidden'));
    await expect(service.drop(3, user)).rejects.toThrow('hidden');
    await expect(service.undo(3, user)).rejects.toThrow('hidden');
    expect(repository.findTarget).not.toHaveBeenCalled();
    expect(repository.find).not.toHaveBeenCalled();
  });

  it('restores when the book leaves Abandoned, and only then', async () => {
    repository.find.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5, follow, wasUnfollowed: false });
    repository.findMarked.mockResolvedValue([
      { bookId: 10, previousStatus: 'unread' },
      { bookId: 11, previousStatus: 'want_to_read' },
    ]);
    events.emit(ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED, { userId: 7, bookId: 3, previousStatus: 'reading', newStatus: 'abandoned' });
    expect(repository.find).not.toHaveBeenCalled();
    events.emit(ACHIEVEMENT_EVENT_BOOK_STATUS_CHANGED, { userId: 7, bookId: 3, previousStatus: 'abandoned', newStatus: 'reading' });
    await vi.waitFor(() => expect(releases.undropSeries).toHaveBeenCalledWith(7, 'The Saga', 5, follow, false));
    expect(statuses.bulkSetManual.mock.calls).toEqual([
      [7, [10], 'unread'],
      [7, [11], 'want_to_read'],
    ]);
  });

  it('does the work once for two undos at the same time', async () => {
    repository.find.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5, follow, wasUnfollowed: false });
    repository.findMarked.mockResolvedValue([{ bookId: 10, previousStatus: 'unread' }]);
    const restored = [{ bookId: 10, status: 'unread' }];
    await expect(Promise.all([service.undo(3, user), service.undo(3, user)])).resolves.toEqual([{ restored }, { restored }]);
    expect(statuses.bulkSetManual).toHaveBeenCalledTimes(1);
  });

  it('lets a drop finish marking before an undo starts', async () => {
    let marked!: () => void;
    repository.findCandidates.mockResolvedValue([{ dropId: 1, userId: 7, bookId: 10, previousStatus: 'unread' }]);
    repository.find.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5, follow, wasUnfollowed: false });
    repository.findMarked.mockResolvedValue([{ bookId: 10, previousStatus: 'unread' }]);
    statuses.bulkSetManual.mockImplementationOnce(() => new Promise<void>((resolve) => (marked = resolve)));
    const dropping = service.drop(3, user);
    await vi.waitFor(() => expect(statuses.bulkSetManual).toHaveBeenCalledWith(7, [10], 'not_interested'));
    const undoing = service.undo(3, user);
    await new Promise((resolve) => setImmediate(resolve));
    expect(repository.find).not.toHaveBeenCalled();
    marked();
    await dropping;
    await expect(undoing).resolves.toEqual({ restored: [{ bookId: 10, status: 'unread' }] });
    expect(statuses.bulkSetManual).toHaveBeenLastCalledWith(7, [10], 'unread');
  });

  it('keeps the drop when an undo fails, so it can be asked for again', async () => {
    repository.find.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5, follow, wasUnfollowed: false });
    repository.findMarked.mockResolvedValue([{ bookId: 10, previousStatus: 'unread' }]);
    statuses.bulkSetManual.mockRejectedValueOnce(new Error('down'));
    await expect(service.undo(3, user)).rejects.toThrow('down');
    expect(repository.remove).not.toHaveBeenCalled();
    await expect(service.undo(3, user)).resolves.toEqual({ restored: [{ bookId: 10, status: 'unread' }] });
    expect(repository.remove).toHaveBeenCalledWith(1);
  });

  it('takes a drop back whole when it could not be set up', async () => {
    releases.dropSeries.mockResolvedValue({ follow, wasUnfollowed: false });
    repository.saveFollow.mockRejectedValueOnce(new Error('down'));
    await expect(service.drop(3, user)).rejects.toThrow('down');
    expect(releases.undropSeries).toHaveBeenCalledWith(7, 'The Saga', 5, follow, false);
    expect(repository.remove).toHaveBeenCalledWith(1);
    expect(repository.findCandidates).not.toHaveBeenCalled();
  });

  it('undoes a drop whose book left Abandoned while it was made', async () => {
    repository.findTarget.mockResolvedValueOnce({ seriesId: 5, seriesName: 'The Saga' }).mockResolvedValueOnce(null);
    repository.find.mockResolvedValue({ id: 1, userId: 7, bookId: 3, seriesId: 5, follow, wasUnfollowed: false });
    repository.findMarked.mockResolvedValue([]);
    await expect(service.drop(3, user)).resolves.toMatchObject({ markedBookIds: [], unfollowed: false });
    expect(releases.undropSeries).toHaveBeenCalledWith(7, 'The Saga', 5, follow, false);
    expect(repository.findCandidates).not.toHaveBeenCalled();
  });

  it('tries books again whose status could not be saved, without holding up other readers', async () => {
    const mine = { dropId: 1, userId: 7, bookId: 10, previousStatus: 'unread' };
    const theirs = { dropId: 2, userId: 8, bookId: 10, previousStatus: 'unread' };
    repository.findCandidates.mockResolvedValueOnce([mine, theirs]);
    statuses.bulkSetManual.mockRejectedValueOnce(new Error('down'));
    await service.sweep();
    expect(repository.release.mock.calls).toEqual([[7, [mine]]]);
    expect(statuses.bulkSetManual).toHaveBeenLastCalledWith(8, [10], 'not_interested');
  });

  it('drops series abandoned earlier once, and tries again after a failure', async () => {
    settings.getValues.mockResolvedValue(new Map());
    repository.findPast.mockResolvedValue([{ userId: 7, bookId: 3, seriesId: 5, seriesName: 'The Saga' }]);
    releases.dropSeries.mockRejectedValueOnce(new Error('down'));
    await service.sweep();
    expect(settings.setValue).not.toHaveBeenCalled();
    expect(repository.findCandidates).toHaveBeenCalledTimes(1);

    await service.sweep();
    expect(repository.create).toHaveBeenLastCalledWith(7, 3, 5);
    expect(settings.setValue).toHaveBeenCalledWith('series_drop_past_done', 'true');
    await service.sweep();
    expect(repository.findPast).toHaveBeenCalledTimes(2);
  });

  it('leaves series abandoned earlier alone when they were done before', async () => {
    await service.sweep();
    await service.sweep();
    expect(settings.getValues).toHaveBeenCalledTimes(1);
    expect(repository.findPast).not.toHaveBeenCalled();
  });

  it('sweeps each reader separately and survives a failure', async () => {
    repository.findCandidates.mockResolvedValueOnce([
      { dropId: 1, userId: 7, bookId: 10, previousStatus: 'unread' },
      { dropId: 2, userId: 8, bookId: 10, previousStatus: 'unread' },
    ]);
    await service.sweep();
    expect(statuses.bulkSetManual.mock.calls).toEqual([
      [7, [10], 'not_interested'],
      [8, [10], 'not_interested'],
    ]);
    repository.findCandidates.mockRejectedValueOnce(new Error('down'));
    await expect(service.sweep()).resolves.toBeUndefined();
  });
});
