import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiError } from '../ai/ai-client.types';
import type { BookService } from '../book/book.service';
import type { ExplicitContentService } from '../explicit-content/explicit-content.service';
import { SceneSkipAdminService } from './scene-skip-admin.service';
import { SceneSkipQueueService } from './scene-skip-queue.service';
import type { SceneSkipRuleService } from './scene-skip-rule.service';
import type { SceneSkipRepository } from './scene-skip.repository';
import type { SceneSkipService } from './scene-skip.service';

const user = { id: 7, active: true, isSuperuser: false, permissions: [Permission.SceneSkipAccess] } as unknown as RequestUser;
const reader = { id: 8, active: true, isSuperuser: false, permissions: [] } as unknown as RequestUser;

function text(bookId: number, over: Record<string, unknown> = {}) {
  return { bookId, fileId: bookId * 10, format: 'epub', role: 'content', textKey: null, words: 0, pageCount: null, scanState: null, ...over };
}

describe('SceneSkipQueueService', () => {
  const repository = {
    costHistory: vi.fn(),
    bookTexts: vi.fn(),
    queuedAmong: vi.fn(),
    enqueue: vi.fn(),
    queuedCount: vi.fn(),
    nextQueued: vi.fn(),
    dequeue: vi.fn(),
    clearQueue: vi.fn(),
  };
  const scans = { sensitiveSlot: vi.fn(), begin: vi.fn() };
  const rule = { matching: vi.fn() };
  const books = { resolveSelectionToIds: vi.fn() };
  const explicit = { visibleBookIds: vi.fn() };
  let service: SceneSkipQueueService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new SceneSkipQueueService(
      repository as unknown as SceneSkipRepository,
      scans as unknown as SceneSkipService,
      rule as unknown as SceneSkipRuleService,
      books as unknown as BookService,
      explicit as unknown as ExplicitContentService,
    );
    scans.sensitiveSlot.mockResolvedValue({ model: 'deepseek', prices: { input: 0.1, output: 0.4 } });
    repository.costHistory.mockResolvedValue({ scans: 0, costMicros: 0, chars: 0 });
    books.resolveSelectionToIds.mockResolvedValue([1, 2, 3, 4, 5, 6]);
    explicit.visibleBookIds.mockImplementation((ids: number[]) => Promise.resolve(new Set(ids)));
    rule.matching.mockResolvedValue(new Set([1, 2, 3, 5, 6]));
    repository.bookTexts.mockResolvedValue([
      text(1, { words: 90_000 }),
      { ...text(1), fileId: 11, format: 'm4b' },
      text(2, { pageCount: 300 }),
      text(3, { scanState: 'ready' }),
      text(4),
      text(5, { scanState: 'running' }),
      text(6),
    ]);
    repository.queuedAmong.mockResolvedValue(new Set());
    repository.queuedCount.mockResolvedValue(3);
    repository.nextQueued.mockResolvedValue(null);
  });

  it('estimates the selection, leaving out books it would not scan', async () => {
    const estimate = await service.estimate({ bookIds: [1, 2, 3, 4, 5, 6] }, true, user);
    expect(estimate).toMatchObject({
      books: 6,
      toScan: 3,
      scanned: 1,
      waiting: 1,
      noEpub: 0,
      notMatching: 1,
      model: 'deepseek',
      basis: 'prices',
      guessed: 1,
    });
    expect(estimate.cost).toBeGreaterThan(0);
    expect(rule.matching).toHaveBeenCalledWith([1, 2, 3, 4, 5, 6]);
  });

  it('takes books outside the rule when asked, and counts books with no text', async () => {
    repository.bookTexts.mockResolvedValue([text(1), { ...text(2), format: 'm4b' }]);
    books.resolveSelectionToIds.mockResolvedValue([1, 2]);
    const estimate = await service.estimate({ bookIds: [1, 2] }, false, user);
    expect(rule.matching).not.toHaveBeenCalled();
    expect(estimate).toMatchObject({ toScan: 1, noEpub: 1, guessed: 1 });
  });

  it('counts and prices more books with the rule off, and every selected book once', async () => {
    const ids = [1, 2, 3, 4, 5, 6];
    const withRule = await service.estimate({ bookIds: ids }, true, user);
    const without = await service.estimate({ bookIds: ids }, false, user);
    expect([withRule.toScan, without.toScan]).toEqual([3, 4]);
    expect(without.cost).toBeGreaterThan(withRule.cost ?? 0);
    for (const one of [withRule, without]) expect(one.toScan + one.scanned + one.waiting + one.noEpub + one.notMatching).toBe(one.books);
  });

  it('costs nothing when nothing is left to scan', async () => {
    books.resolveSelectionToIds.mockResolvedValue([3]);
    await expect(service.estimate({ bookIds: [3] }, false, user)).resolves.toMatchObject({ toScan: 0, cost: 0, basis: null });
  });

  it('refuses people without the permission, and books hidden from them', async () => {
    await expect(service.estimate({ bookIds: [1] }, true, reader)).rejects.toBeInstanceOf(ForbiddenException);
    explicit.visibleBookIds.mockResolvedValue(new Set([1]));
    await expect(service.estimate({ bookIds: [1, 2] }, true, user)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('queues the books to scan and works through them one at a time', async () => {
    repository.enqueue.mockResolvedValue(3);
    repository.nextQueued
      .mockResolvedValueOnce({ bookId: 1, fileId: 10, requestedBy: 7 })
      .mockResolvedValueOnce({ bookId: 2, fileId: 20, requestedBy: null })
      .mockResolvedValueOnce({ bookId: 6, fileId: 60, requestedBy: 7 })
      .mockResolvedValue(null);
    scans.begin
      .mockResolvedValueOnce({ status: {}, finished: Promise.resolve({ state: 'ready', stoppedBy: null, error: null }) })
      .mockRejectedValueOnce(new Error('unreadable'));
    await expect(service.enqueue({ bookIds: [1, 2, 3, 4, 5, 6] }, true, user)).resolves.toEqual({ queued: 3, waiting: 3 });
    expect(repository.enqueue).toHaveBeenCalledWith([
      { bookId: 1, fileId: 10, requestedBy: 7 },
      { bookId: 2, fileId: 20, requestedBy: 7 },
      { bookId: 6, fileId: 60, requestedBy: 7 },
    ]);
    await service.idle();
    expect(scans.begin).toHaveBeenCalledTimes(2);
    expect(scans.begin).toHaveBeenCalledWith(1, 10, false, 7);
    expect(repository.dequeue.mock.calls.map(([bookId]) => bookId)).toEqual([1, 2, 6]);
    await expect(service.status()).resolves.toEqual({ waiting: 3, paused: null });
  });

  it('pauses on an error every later scan would meet, until resumed', async () => {
    repository.nextQueued.mockResolvedValueOnce({ bookId: 1, fileId: 10, requestedBy: 7 }).mockResolvedValue(null);
    scans.begin.mockResolvedValueOnce({ status: {}, finished: Promise.resolve({ state: 'failed', stoppedBy: 'budget', error: 'Budget used up' }) });
    repository.enqueue.mockResolvedValue(1);
    await service.enqueue({ bookIds: [1] }, false, user);
    await service.idle();
    await expect(service.status()).resolves.toEqual({ waiting: 3, paused: 'Budget used up' });
    await expect(service.resume()).resolves.toEqual({ waiting: 3, paused: null });
    await service.idle();
  });

  it('pauses when scene skip is off, and clears the queue', async () => {
    repository.nextQueued.mockResolvedValueOnce({ bookId: 1, fileId: 10, requestedBy: 7 }).mockResolvedValue(null);
    scans.begin.mockRejectedValueOnce(new ForbiddenException({ message: 'Scene skip is turned off in AI settings', errorCode: 'SCENE_SKIP_AI_OFF' }));
    await service.resume();
    await service.idle();
    expect((await service.status()).paused).toBeTruthy();
    expect(repository.dequeue).not.toHaveBeenCalled();
    repository.clearQueue.mockResolvedValue(1);
    repository.queuedCount.mockResolvedValue(0);
    await expect(service.clear(user)).resolves.toEqual({ waiting: 0, paused: null });
  });

  it('skips a book whose scan fails on an AI error of its own', async () => {
    repository.nextQueued.mockResolvedValueOnce({ bookId: 1, fileId: 10, requestedBy: 7 }).mockResolvedValue(null);
    scans.begin.mockRejectedValueOnce(new AiError('invalid-json', 'bad'));
    await service.resume();
    await service.idle();
    expect(repository.dequeue).toHaveBeenCalledWith(1);
    expect((await service.status()).paused).toBeNull();
  });
});

describe('SceneSkipAdminService', () => {
  const repository = { list: vi.fn(), summary: vi.fn() };
  const service = new SceneSkipAdminService(repository as unknown as SceneSkipRepository);

  it('lists scans in dollars, with no scenes counted until a scan is ready', async () => {
    const startedAt = new Date('2026-12-20T10:00:00Z');
    repository.list.mockResolvedValue({
      total: 2,
      rows: [
        {
          key: 'a',
          bookId: 1,
          fileId: 2,
          title: 'A',
          state: 'ready',
          scenes: 3,
          done: 5,
          total: 5,
          model: 'm',
          costMicros: 1500,
          error: null,
          startedAt,
          finishedAt: startedAt,
          startedBy: 'Hads',
        },
        {
          key: 'b',
          bookId: null,
          fileId: null,
          title: null,
          state: 'odd',
          scenes: 2,
          done: 1,
          total: 5,
          model: null,
          costMicros: null,
          error: 'x',
          startedAt,
          finishedAt: null,
          startedBy: null,
        },
      ],
    });
    const list = await service.list({ search: null, sort: 'scanned', direction: 'desc', offset: 0, limit: 50 });
    expect(list.items[0]).toMatchObject({ state: 'ready', scenes: 3, cost: 0.0015, finishedAt: startedAt.toISOString() });
    expect(list.items[1]).toMatchObject({ state: 'failed', scenes: 0, cost: null, finishedAt: null });
  });

  it('sums every scan in dollars', async () => {
    repository.summary.mockResolvedValue({
      scans: 2,
      ready: 1,
      failed: 1,
      running: 0,
      withScenes: 1,
      costMicros: 20_000,
      medianCostMicros: null,
      models: [{ model: 'm', scans: 2, averageCostMicros: 10_000 }],
    });
    await expect(service.summary()).resolves.toMatchObject({ cost: 0.02, medianCost: null, models: [{ model: 'm', scans: 2, averageCost: 0.01 }] });
  });
});
