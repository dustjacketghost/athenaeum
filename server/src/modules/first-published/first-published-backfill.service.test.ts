import { Logger } from '@nestjs/common';

import { FIRST_PUBLISHED_FILLED_KEY, FirstPublishedBackfillService } from './first-published-backfill.service';

describe('FirstPublishedBackfillService', () => {
  const repository = { fillBatch: vi.fn() };
  const appSettings = { getValue: vi.fn(), setValue: vi.fn() };
  const metadataScore = { getWeights: vi.fn(), requestRecalculation: vi.fn() };
  const bookChanges = { notify: vi.fn() };
  let service: FirstPublishedBackfillService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    metadataScore.getWeights.mockResolvedValue({ originalPublishedYear: 0 });
    service = new FirstPublishedBackfillService(repository as never, appSettings as never, metadataScore as never, bookChanges as never);
  });

  it('goes through every batch, then remembers it is done', async () => {
    repository.fillBatch
      .mockResolvedValueOnce({ filled: 500, lastBookId: 700 })
      .mockResolvedValueOnce({ filled: 2, lastBookId: 712 })
      .mockResolvedValueOnce({ filled: 0, lastBookId: null });

    await service.run();

    expect(repository.fillBatch.mock.calls).toEqual([
      [0, 500],
      [700, 500],
      [712, 500],
    ]);
    expect(appSettings.setValue).toHaveBeenCalledWith(FIRST_PUBLISHED_FILLED_KEY, expect.any(String));
    expect(bookChanges.notify).toHaveBeenCalledWith({ everyone: true });
    expect(metadataScore.requestRecalculation).not.toHaveBeenCalled();
  });

  it('never runs twice', async () => {
    appSettings.getValue.mockResolvedValue('2026-12-30T00:00:00.000Z');
    await service.run();
    expect(repository.fillBatch).not.toHaveBeenCalled();
  });

  it('tries again at the next start when a batch fails, without failing this one', async () => {
    repository.fillBatch.mockRejectedValue(new Error('database unavailable'));
    await expect(service.run()).resolves.toBeUndefined();
    expect(appSettings.setValue).not.toHaveBeenCalled();
  });

  it('scores the books again only when the score counts the field', async () => {
    metadataScore.getWeights.mockResolvedValue({ originalPublishedYear: 5 });
    repository.fillBatch.mockResolvedValueOnce({ filled: 1, lastBookId: 1 }).mockResolvedValueOnce({ filled: 0, lastBookId: null });
    await service.run();
    expect(metadataScore.requestRecalculation).toHaveBeenCalledOnce();
  });
});
