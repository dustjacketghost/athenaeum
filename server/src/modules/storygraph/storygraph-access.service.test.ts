import { StorygraphAccessService } from './storygraph-access.service';
import type { StorygraphAccessRow } from '../../db/schema';

const NOW = new Date('2026-12-29T12:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function makeService(connected = true) {
  let row: StorygraphAccessRow | null = null;
  const repository = {
    findAccess: vi.fn(() => Promise.resolve(connected ? { access: row } : undefined)),
    saveAccess: vi.fn((userId: number, values: Partial<StorygraphAccessRow>) => {
      row = {
        ...(row ?? {
          userId,
          refusalReason: null,
          refusalStatus: null,
          refusedSince: null,
          lastRefusedAt: null,
          lastAnsweredAt: null,
          tries: 0,
          nextTryAt: null,
        }),
        ...values,
      };
      return Promise.resolve();
    }),
  };
  return { service: new StorygraphAccessService(repository as never), repository, row: () => row };
}

describe('StorygraphAccessService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const at = (ms: number) => new Date(NOW.getTime() + ms);
  const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it('keeps when the refusals began and the planned try while more requests are refused', async () => {
    const { service } = makeService();
    await service.noteAnswered(7);
    pass(HOUR);
    await service.noteRefused(7, 'bot_check', 403);
    pass(5 * MINUTE);
    await service.noteRefused(7, 'refused', 403);

    expect(await service.refusal(7)).toEqual({
      reason: 'refused',
      status: 403,
      since: at(HOUR).toISOString(),
      lastTriedAt: at(HOUR + 5 * MINUTE).toISOString(),
      lastAnsweredAt: NOW.toISOString(),
      nextTryAt: at(HOUR + 15 * MINUTE).toISOString(),
    });
  });

  it('waits longer after every failed try, up to six hours', async () => {
    const { service, row } = makeService();
    await service.noteRefused(7, 'bot_check', 403);
    const waits = [row()!.nextTryAt!.getTime() - Date.now()];
    for (let i = 0; i < 4; i += 1) {
      await service.tryFailed(7);
      waits.push(row()!.nextTryAt!.getTime() - Date.now());
    }
    expect(waits).toEqual([15 * MINUTE, HOUR, 3 * HOUR, 6 * HOUR, 6 * HOUR]);
  });

  it('clears the refusal and tries what waits straight away once StoryGraph answers', async () => {
    const { service, row } = makeService();
    await service.noteRefused(7, 'bot_check', 403);
    pass(MINUTE);
    await service.noteAnswered(7);

    expect(await service.refusal(7)).toBeNull();
    expect(row()!.nextTryAt).toEqual(at(MINUTE));
  });

  it('carries on with the longer waits when refused again soon after an answer', async () => {
    const { service, row } = makeService();
    await service.noteRefused(7, 'bot_check', 403);
    await service.noteAnswered(7);
    pass(MINUTE);
    await service.noteRefused(7, 'bot_check', 403);
    expect(row()!.nextTryAt!.getTime() - Date.now()).toBe(HOUR);

    await service.noteAnswered(7);
    pass(7 * HOUR);
    await service.noteRefused(7, 'bot_check', 403);
    expect(row()!.nextTryAt!.getTime() - Date.now()).toBe(15 * MINUTE);
  });

  it('writes an answer at most every ten minutes, except right after a refusal', async () => {
    const { service, repository } = makeService();
    await service.noteAnswered(7);
    await service.noteAnswered(7);
    expect(repository.saveAccess).toHaveBeenCalledTimes(1);
    await service.noteRefused(7, 'down', 503);
    await service.noteAnswered(7);
    expect(repository.saveAccess).toHaveBeenCalledTimes(3);
    pass(11 * MINUTE);
    await service.noteAnswered(7);
    expect(repository.saveAccess).toHaveBeenCalledTimes(4);
  });

  it('plans no try while signed out, until fresh cookies are saved', async () => {
    const { service, row } = makeService();
    await service.noteSignedOut(7);
    expect(await service.refusal(7)).toMatchObject({ reason: 'signed_out', nextTryAt: null });

    pass(HOUR);
    await service.noteCookiesSaved(7);
    expect(await service.refusal(7)).toBeNull();
    expect(row()!.nextTryAt).toEqual(at(HOUR));
  });

  it('keeps nothing for someone without a saved sign-in, and never fails the request', async () => {
    const { service, repository } = makeService(false);
    await service.noteRefused(7, 'bot_check', 403);
    expect(repository.saveAccess).not.toHaveBeenCalled();

    repository.findAccess.mockRejectedValueOnce(new Error('database is away'));
    await expect(service.noteAnswered(7)).resolves.toBeUndefined();
  });
});
