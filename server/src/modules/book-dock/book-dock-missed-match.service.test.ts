import type { BookDockMetadata } from '@bookorbit/types';

import { BookDockMissedMatchService, MATCH_CHECK_MAX_WAIT_MS, MATCH_CHECK_SETTLE_MS } from './book-dock-missed-match.service';
import type { BookDockMatchCheckRow } from './book-dock.repository';

const clementine = { title: 'Clementine H. Hopeful Is Not a Hero', authors: ['Noah Corey'] } as BookDockMetadata;

function waiting(id: number, overrides: Partial<BookDockMatchCheckRow> = {}): BookDockMatchCheckRow {
  return { id, dockId: 1, targetLibraryId: 5, embeddedMetadata: clementine, fetchedMetadata: null, selectedMetadata: null, ...overrides };
}

const globalSettings = {
  autoFetchMetadata: true,
  autoFinalizeEnabled: false,
  autoFinalizeThreshold: 80,
  autoFinalizeMetadataMode: 'safe_merge',
  autoFinalizeLibraryId: null as number | null,
  autoFinalizeFolderId: null as number | null,
};

function makeService(rows: BookDockMatchCheckRow[] = [], settings: Partial<typeof globalSettings> = {}) {
  const listeners: Array<() => void> = [];
  const repo = {
    findFilesForMatchCheck: vi.fn((limit: number, afterId: number) => Promise.resolve(rows.filter((row) => row.id > afterId).slice(0, limit))),
  };
  const duplicates = { findMatches: vi.fn().mockResolvedValue(new Map()) };
  const finalize = { isPersonFiling: vi.fn().mockReturnValue(false), reviewHolds: vi.fn() };
  const appSettings = { getBookDockSettings: vi.fn().mockResolvedValue({ ...globalSettings, ...settings }) };
  const dockRegistry = { all: vi.fn().mockResolvedValue([{ id: 1, autoFinalizeMetadataMode: null }]) };
  const scanner = { onBooksAdded: vi.fn((listener: () => void) => listeners.push(listener)) };
  const service = new BookDockMissedMatchService(
    repo as never,
    duplicates as never,
    finalize as never,
    appSettings as never,
    dockRegistry as never,
    scanner as never,
  );
  service.onModuleInit();
  return { service, repo, duplicates, finalize, addBook: () => listeners.forEach((listener) => listener()) };
}

describe('BookDockMissedMatchService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reviews a waiting file once a matching book joins its library', async () => {
    const { duplicates, finalize, addBook } = makeService([waiting(1), waiting(2, { embeddedMetadata: { title: 'Other' } })]);
    duplicates.findMatches.mockResolvedValue(new Map([[1, [{ libraryId: 5, bookId: 300 }]]]));

    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);

    expect(duplicates.findMatches).toHaveBeenCalledWith(
      [expect.objectContaining({ fileId: 1, metadata: expect.objectContaining(clementine) }), expect.objectContaining({ fileId: 2 })],
      [5],
    );
    expect(finalize.reviewHolds.mock.calls).toEqual([[[1]]]);
  });

  it('catches up at startup on matches missed earlier', async () => {
    const { service, duplicates, finalize } = makeService([waiting(1)]);
    duplicates.findMatches.mockResolvedValue(new Map([[1, [{ libraryId: 5, bookId: 300 }]]]));

    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);

    expect(finalize.reviewHolds).toHaveBeenCalledWith([1]);
  });

  it('leaves a file alone when only another library holds the book', async () => {
    const { duplicates, finalize, addBook } = makeService([waiting(1), waiting(2, { targetLibraryId: 6 })]);
    duplicates.findMatches.mockResolvedValue(new Map([[1, [{ libraryId: 6, bookId: 300 }]]]));

    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);

    expect(finalize.reviewHolds).not.toHaveBeenCalled();
  });

  it('skips a file with no destination, and uses the default library for Unsorted when it files by itself', async () => {
    const unsorted = [waiting(1, { dockId: null, targetLibraryId: null })];
    const off = makeService(unsorted);
    off.addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    expect(off.duplicates.findMatches).toHaveBeenCalledWith([], []);

    const on = makeService(unsorted, { autoFinalizeEnabled: true, autoFinalizeLibraryId: 9 });
    on.addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    expect(on.duplicates.findMatches).toHaveBeenCalledWith([expect.objectContaining({ fileId: 1 })], [9]);
  });

  it('checks once for a burst of books, and does not wait forever while they keep arriving', async () => {
    const { repo, addBook } = makeService();
    for (let elapsed = 0; elapsed < MATCH_CHECK_MAX_WAIT_MS; elapsed += 1_000) {
      expect(repo.findFilesForMatchCheck).not.toHaveBeenCalled();
      addBook();
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(repo.findFilesForMatchCheck).toHaveBeenCalledTimes(1);
  });

  it('waits until the batch a person is filing ends', async () => {
    const { repo, finalize, addBook } = makeService([waiting(1)]);
    finalize.isPersonFiling.mockReturnValue(true);
    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_MAX_WAIT_MS * 2);
    expect(repo.findFilesForMatchCheck).not.toHaveBeenCalled();

    finalize.isPersonFiling.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    expect(repo.findFilesForMatchCheck).toHaveBeenCalled();
  });

  it('reads every page of a large dock', async () => {
    const { duplicates, addBook } = makeService(Array.from({ length: 120 }, (_, index) => waiting(index + 1)));
    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    expect(duplicates.findMatches.mock.calls.map(([inputs]) => (inputs as unknown[]).length)).toEqual([50, 50, 20]);
  });

  it('survives a failed check and runs the next one', async () => {
    const { repo, addBook } = makeService();
    repo.findFilesForMatchCheck.mockRejectedValueOnce(new Error('database away'));
    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_SETTLE_MS);
    expect(repo.findFilesForMatchCheck).toHaveBeenCalledTimes(2);
  });

  it('does nothing after shutdown', async () => {
    const { service, repo, addBook } = makeService();
    addBook();
    await service.onModuleDestroy();
    addBook();
    await vi.advanceTimersByTimeAsync(MATCH_CHECK_MAX_WAIT_MS);
    expect(repo.findFilesForMatchCheck).not.toHaveBeenCalled();
  });
});
