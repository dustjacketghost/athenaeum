import { APP_SETTING_KEYS } from '../../common/constants/app-settings.constants';
import { BOOK_DOCK_MATCH_RULES_VERSION } from './book-dock-match-score';
import { BookDockRescoreService, RESCORE_DELAY_MS } from './book-dock-rescore.service';
import type { BookDockRescoreRow } from './book-dock.repository';

const slowBurn = { title: 'Slow Burn', authors: ['Trinity Nguyen'] };

function waiting(id: number, confidence: number): BookDockRescoreRow {
  return {
    id,
    fileName: 'book.epub',
    confidence,
    embeddedMetadata: { ...slowBurn, isbn13: '9780441013593' },
    fetchedMetadata: { ...slowBurn, isbn13: '9780306406157' },
    scoredFrom: 'fingerprint',
  };
}

function makeService(rows: BookDockRescoreRow[], storedVersion: string | null = null) {
  const repo = {
    findFilesToRescore: vi.fn((limit: number, afterId: number) => Promise.resolve(rows.filter((row) => row.id > afterId).slice(0, limit))),
    replaceConfidence: vi.fn().mockResolvedValue(true),
  };
  const finalize = { isPersonFiling: vi.fn().mockReturnValue(false), reviewHolds: vi.fn(), enqueueAutoFinalize: vi.fn() };
  const appSettings = { getValue: vi.fn().mockResolvedValue(storedVersion), setValue: vi.fn().mockResolvedValue(undefined) };
  const gateway = { emitChanged: vi.fn() };
  const service = new BookDockRescoreService(repo as never, finalize as never, appSettings as never, gateway as never);
  return { service, repo, finalize, appSettings, gateway };
}

describe('BookDockRescoreService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('scores waiting files again after the rules change, without filing any', async () => {
    const { service, repo, finalize, appSettings, gateway } = makeService([waiting(1, 10), waiting(2, 95)]);

    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(RESCORE_DELAY_MS);

    expect(repo.replaceConfidence.mock.calls).toEqual([[expect.objectContaining({ id: 1, confidence: 10, scoredFrom: 'fingerprint' }), 95]]);
    expect(finalize.reviewHolds.mock.calls).toEqual([[[1]]]);
    expect(finalize.enqueueAutoFinalize).not.toHaveBeenCalled();
    expect(appSettings.setValue).toHaveBeenCalledWith(APP_SETTING_KEYS.BOOK_DOCK_MATCH_RULES_VERSION, String(BOOK_DOCK_MATCH_RULES_VERSION));
    expect(gateway.emitChanged).toHaveBeenCalledOnce();
  });

  it('does nothing once the current rules have been applied', async () => {
    const { service, repo } = makeService([waiting(1, 10)], String(BOOK_DOCK_MATCH_RULES_VERSION));

    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(RESCORE_DELAY_MS);

    expect(repo.findFilesToRescore).not.toHaveBeenCalled();
  });

  it('waits for a person to finish filing', async () => {
    const { service, repo, finalize, appSettings } = makeService([waiting(1, 10)]);
    finalize.isPersonFiling.mockReturnValueOnce(true);

    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(RESCORE_DELAY_MS);
    expect(repo.replaceConfidence).not.toHaveBeenCalled();
    expect(appSettings.setValue).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(RESCORE_DELAY_MS);
    expect(repo.replaceConfidence).toHaveBeenCalledOnce();
  });

  it('runs again on the next start when a pass fails', async () => {
    const { service, repo, finalize, appSettings } = makeService([waiting(1, 10), waiting(2, 10)]);
    repo.replaceConfidence.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('connection lost'));

    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(RESCORE_DELAY_MS);

    expect(appSettings.setValue).not.toHaveBeenCalled();
    expect(finalize.reviewHolds.mock.calls).toEqual([[[1]]]);
  });
});
