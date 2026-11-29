import { describe, expect, it, vi } from 'vitest';

import type {
  AudiobookshelfBookLibraryItemRecord,
  AudiobookshelfMediaProgressRecord,
} from '../migration/adapters/audiobookshelf/audiobookshelf-source.types';
import { fetchAudiobookshelfHistory, toRecord } from './audiobookshelf-history.source';

function item(id = 'li_1'): AudiobookshelfBookLibraryItemRecord {
  return {
    id,
    mediaType: 'book',
    book: { id: `b_${id}`, title: 'Dune', authors: [{ name: 'Frank Herbert' }], isbn: '9780441013593', asin: 'B002V1OF70', duration: 1000 },
  };
}

function progress(overrides: Partial<AudiobookshelfMediaProgressRecord> = {}): AudiobookshelfMediaProgressRecord {
  return {
    userId: 'u1',
    mediaItemId: 'b_li_1',
    mediaItemType: 'book',
    libraryItemId: 'li_1',
    duration: 1000,
    currentTime: 250,
    progress: 0.25,
    isFinished: false,
    startedAt: Date.UTC(2024, 0, 2, 12),
    finishedAt: null,
    ...overrides,
  };
}

describe('toRecord', () => {
  it('turns an in-progress book into a current read with its exact position', () => {
    expect(toRecord(progress(), item())).toMatchObject({
      key: 'abs_li_1',
      status: 'reading',
      progressPercent: 25,
      positionSeconds: 250,
      asin: 'B002V1OF70',
      isbns: ['9780441013593'],
      reads: [{ startedOn: '2024-01-02', finishedOn: null }],
    });
  });

  it('carries start and finish dates for a finished book', () => {
    const record = toRecord(progress({ isFinished: true, finishedAt: Date.UTC(2024, 1, 3, 12), currentTime: 1000 }), item());
    expect(record).toMatchObject({
      status: 'read',
      progressPercent: 100,
      positionSeconds: null,
      reads: [{ startedOn: '2024-01-02', finishedOn: '2024-02-03' }],
    });
  });

  it('uses ebook progress when there is no listening position', () => {
    expect(toRecord(progress({ currentTime: 0, progress: 0, ebookProgress: 0.6 }), item())).toMatchObject({
      progressPercent: 60,
      positionSeconds: null,
    });
  });

  it('skips a book that was opened but never started', () => {
    expect(toRecord(progress({ currentTime: 0, progress: 0 }), item())).toBeNull();
  });
});

describe('fetchAudiobookshelfHistory', () => {
  it('reads only the key owner progress for books and looks up just those items', async () => {
    const connector = {
      getStatus: vi.fn().mockResolvedValue({ sourceVersion: '2.30.0' }),
      authorize: vi.fn().mockResolvedValue({ id: 'u1', username: 'hads', type: 'admin' }),
      getUserDetails: vi.fn().mockResolvedValue({
        mediaProgress: [progress(), progress({ mediaItemType: 'podcastEpisode', libraryItemId: 'pod' })],
        bookmarks: [],
      }),
      getExpandedItems: vi.fn().mockResolvedValue([item()]),
    };

    const records = await fetchAudiobookshelfHistory('http://10.0.0.5:13378', 'key', connector as never);

    expect(connector.getUserDetails).toHaveBeenCalledWith(expect.objectContaining({ allowPrivateNetwork: true }), 'u1');
    expect(connector.getExpandedItems).toHaveBeenCalledWith(expect.anything(), ['li_1']);
    expect(records).toHaveLength(1);
  });
});
