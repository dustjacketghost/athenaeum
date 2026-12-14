import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AbandonedReopenRepairService } from './abandoned-reopen-repair.service';

describe('AbandonedReopenRepairService', () => {
  const tx = {};
  let repo: {
    findReopenedAbandoned: ReturnType<typeof vi.fn>;
    bookTransaction: ReturnType<typeof vi.fn>;
    undoReopen: ReturnType<typeof vi.fn>;
    project: ReturnType<typeof vi.fn>;
  };
  let events: { notifyChanged: ReturnType<typeof vi.fn> };
  let service: AbandonedReopenRepairService;

  beforeEach(() => {
    repo = {
      findReopenedAbandoned: vi.fn().mockResolvedValue([]),
      bookTransaction: vi.fn((_userId: number, _bookId: number, callback: (tx: object) => Promise<unknown>) => callback(tx)),
      undoReopen: vi.fn().mockResolvedValue({ startedOn: '2026-12-10' }),
      project: vi.fn().mockResolvedValue(undefined),
    };
    events = { notifyChanged: vi.fn() };
    service = new AbandonedReopenRepairService(repo as never, events as never);
  });

  it('puts each reopened book back to Abandoned', async () => {
    repo.findReopenedAbandoned.mockResolvedValueOnce([
      { userId: 1, bookId: 10, attemptId: 2, abandonedId: 1 },
      { userId: 1, bookId: 11, attemptId: 4, abandonedId: 3 },
    ]);

    await service.onApplicationBootstrap();

    expect(repo.undoReopen).toHaveBeenCalledWith(tx, 1, 10, 2, 1);
    expect(repo.undoReopen).toHaveBeenCalledWith(tx, 1, 11, 4, 3);
    expect(repo.project).toHaveBeenCalledWith(tx, 1, 10, {
      status: 'abandoned',
      source: 'manual',
      startedAt: new Date('2026-12-10T00:00:00.000Z'),
      finishedAt: null,
    });
    expect(events.notifyChanged).toHaveBeenCalledTimes(1);
    expect(events.notifyChanged).toHaveBeenCalledWith(1);
  });

  it('leaves the status alone when the read was already closed or removed', async () => {
    repo.findReopenedAbandoned.mockResolvedValueOnce([{ userId: 1, bookId: 10, attemptId: 2, abandonedId: 1 }]);
    repo.undoReopen.mockResolvedValueOnce(null);

    await service.onApplicationBootstrap();

    expect(repo.project).not.toHaveBeenCalled();
    expect(events.notifyChanged).not.toHaveBeenCalled();
  });

  it('keeps going through full batches and stops when one repairs nothing', async () => {
    const batch = Array.from({ length: 100 }, (_, index) => ({ userId: 1, bookId: index + 1, attemptId: index + 200, abandonedId: index + 100 }));
    repo.findReopenedAbandoned.mockResolvedValueOnce(batch).mockResolvedValueOnce(batch);
    repo.undoReopen.mockResolvedValue(null);
    for (let index = 0; index < 100; index++) repo.undoReopen.mockResolvedValueOnce({ startedOn: null });

    await service.onApplicationBootstrap();

    expect(repo.findReopenedAbandoned).toHaveBeenCalledTimes(2);
    expect(repo.project).toHaveBeenCalledTimes(100);
  });

  it('does not stop the server from starting when the repair fails', async () => {
    repo.findReopenedAbandoned.mockRejectedValueOnce(new Error('db down'));

    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
