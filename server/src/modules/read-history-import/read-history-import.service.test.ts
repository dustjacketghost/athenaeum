import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReadHistoryImportService } from './read-history-import.service';
import type { ReadHistoryLocalBook } from './read-history-import.types';

vi.mock('./audiobookshelf-history.source', () => ({ fetchAudiobookshelfHistory: vi.fn() }));
import { fetchAudiobookshelfHistory } from './audiobookshelf-history.source';

const HEADER = 'Title,Authors,ISBN/UID,Read Status,Last Date Read,Dates Read,Star Rating';

const repo = { findCandidateBooks: vi.fn(), seedEbookProgress: vi.fn() };
const libraryService = { findAccessibleLibraryIds: vi.fn() };
const userBookStatusService = { updateManual: vi.fn() };
const readingAttempts = { importExternalRead: vi.fn(), coalesceChanges: vi.fn((operation: () => unknown) => operation()) };
const bookService = { bulkSetRating: vi.fn() };
const audiobookService = { importPlaybackPosition: vi.fn() };

const user = { id: 7, isSuperuser: true, contentFilters: undefined } as never;

function local(overrides: Partial<ReadHistoryLocalBook>): ReadHistoryLocalBook {
  return {
    bookId: 1,
    primaryFileId: 11,
    primaryFileFormat: 'epub',
    title: 'Dune',
    isbn13: null,
    isbn10: null,
    audibleId: null,
    hardcoverMetadataId: null,
    authors: ['Frank Herbert'],
    status: null,
    startedAt: null,
    finishedAt: null,
    progress: null,
    rating: null,
    ...overrides,
  };
}

function makeService() {
  return new ReadHistoryImportService(
    repo as never,
    libraryService as never,
    userBookStatusService as never,
    readingAttempts as never,
    bookService as never,
    audiobookService as never,
  );
}

describe('ReadHistoryImportService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    libraryService.findAccessibleLibraryIds.mockResolvedValue([1]);
    repo.findCandidateBooks.mockResolvedValue([
      local({ bookId: 1, isbn13: '9780441013593' }),
      local({ bookId: 2, title: 'Piranesi', authors: ['Susanna Clarke'], isbn13: '9781635575637', status: 'read', rating: 5 }),
      local({ bookId: 3, title: 'Hyperion', authors: ['Dan Simmons'], isbn13: '9780553283686' }),
    ]);
  });

  it('imports StoryGraph reads, statuses and rounded ratings for the default rows', async () => {
    const csv = [
      HEADER,
      'Dune,Frank Herbert,9780441013593,read,2021/01/20,"2019/01/01-2019/02/01, 2021/01/02-2021/01/20",4.25',
      'Piranesi,Susanna Clarke,9781635575637,did-not-finish,,,2',
      'Hyperion,Dan Simmons,9780553283686,to-read,,,4.75',
    ].join('\n');

    const result = await makeService().applyStorygraph(user, { csv });

    expect(readingAttempts.importExternalRead).toHaveBeenCalledTimes(2);
    expect(readingAttempts.importExternalRead).toHaveBeenCalledWith(7, 1, expect.objectContaining({ provider: 'storygraph', endedOn: '2021-01-20' }));
    expect(userBookStatusService.updateManual).toHaveBeenCalledWith(
      7,
      1,
      { status: 'read', startedAt: new Date('2021-01-02T00:00:00.000Z'), finishedAt: new Date('2021-01-20T00:00:00.000Z') },
      { startedOn: '2021-01-02', endedOn: '2021-01-20' },
    );
    expect(userBookStatusService.updateManual).toHaveBeenCalledWith(7, 3, { status: 'want_to_read' });
    expect(userBookStatusService.updateManual).not.toHaveBeenCalledWith(7, 2, expect.anything(), expect.anything());
    expect(bookService.bulkSetRating).toHaveBeenCalledWith([1], 4.25, user);
    expect(bookService.bulkSetRating).toHaveBeenCalledWith([3], 4.75, user);
    expect(result).toMatchObject({ applied: 2, statusesApplied: 2, ratingsApplied: 2, failed: 0 });
  });

  it('imports only the selected rows when keys are given', async () => {
    const csv = [HEADER, 'Dune,Frank Herbert,9780441013593,read,2021/01/20,,', 'Hyperion,Dan Simmons,9780553283686,to-read,,,'].join('\n');
    const preview = await makeService().previewStorygraph(user, { csv });
    const hyperion = preview.rows.find((row) => row.localBookId === 3)!;

    await makeService().applyStorygraph(user, { csv, selectedKeys: [hyperion.key] });

    expect(userBookStatusService.updateManual).toHaveBeenCalledTimes(1);
    expect(userBookStatusService.updateManual).toHaveBeenCalledWith(7, 3, { status: 'want_to_read' });
  });

  it('seeds an Audiobookshelf listening position for an audiobook and keeps going after a failed row', async () => {
    repo.findCandidateBooks.mockResolvedValue([
      local({ bookId: 1, primaryFileFormat: 'm4b', audibleId: 'B002V1OF70' }),
      local({ bookId: 3, title: 'Hyperion', authors: ['Dan Simmons'], isbn13: '9780553283686' }),
    ]);
    vi.mocked(fetchAudiobookshelfHistory).mockResolvedValue([
      {
        key: 'abs_1',
        title: 'Dune',
        authors: ['Frank Herbert'],
        isbns: [],
        asin: 'B002V1OF70',
        statusLabel: 'In progress (25%)',
        status: 'reading',
        reads: [{ startedOn: '2024-01-02', finishedOn: null }],
        progressPercent: 25,
        positionSeconds: 250,
        sourceRating: null,
      },
      {
        key: 'abs_3',
        title: 'Hyperion',
        authors: ['Dan Simmons'],
        isbns: ['9780553283686'],
        asin: null,
        statusLabel: 'Finished',
        status: 'read',
        reads: [{ startedOn: '2024-02-01', finishedOn: '2024-02-03' }],
        progressPercent: 100,
        positionSeconds: null,
        sourceRating: null,
      },
    ]);
    audiobookService.importPlaybackPosition.mockResolvedValue(true);
    userBookStatusService.updateManual.mockImplementation((_userId: number, bookId: number) =>
      bookId === 3 ? Promise.reject(new Error('boom')) : Promise.resolve(),
    );

    const result = await makeService().applyAudiobookshelf(user, { serverUrl: 'http://abs:13378', apiKey: 'key' });

    expect(userBookStatusService.updateManual).toHaveBeenCalledWith(
      7,
      1,
      { status: 'reading', startedAt: new Date('2024-01-02T00:00:00.000Z'), finishedAt: null },
      { startedOn: '2024-01-02', endedOn: null },
    );
    expect(audiobookService.importPlaybackPosition).toHaveBeenCalledWith(1, 250, user);
    expect(readingAttempts.importExternalRead).toHaveBeenCalledWith(7, 3, expect.objectContaining({ provider: 'audiobookshelf' }));
    expect(result).toMatchObject({ applied: 1, statusesApplied: 1, progressApplied: 1, failed: 1 });
  });
});
