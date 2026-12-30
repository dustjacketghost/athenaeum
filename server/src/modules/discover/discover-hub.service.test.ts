import { ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { Permission, type DiscoveryWork } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import type { BookRequestService } from '../book-request/book-request.service';
import type { LibraryService } from '../library/library.service';
import type { NewReleasesService } from '../new-releases/new-releases.service';
import type { DiscoverHubRepository } from './discover-hub.repository';
import { DiscoverHubService } from './discover-hub.service';
import type { DiscoverRepository } from './discover.repository';
import type { DiscoverService } from './discover.service';

const HASH = 'a'.repeat(64);
const reader = { id: 3, isSuperuser: false, permissions: [Permission.DiscoverExternal, Permission.NewReleasesAccess] } as unknown as RequestUser;
const work: DiscoveryWork = {
  workKey: 'one|jane writer',
  title: 'One',
  authors: ['Jane Writer'],
  coverUrl: '/api/v1/discover/covers/audible/51abc',
  coverShape: 'square',
  links: [{ source: 'audible', id: 'B0AUDIO001', url: 'https://www.audible.com/pd/B0AUDIO001' }],
  seriesName: 'The Saga',
  seriesIndex: '2.5',
};

function row(id: number, overrides: object = {}) {
  return {
    id,
    userId: 3,
    fulfillerUserId: null,
    mediaKind: 'audiobook',
    status: 'pending',
    title: 'One',
    authors: ['Jane Writer'],
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    companionRequestId: null,
    requestedAt: new Date('2026-12-20T00:00:00Z'),
    ...overrides,
  };
}

describe('DiscoverHubService', () => {
  const repository = { requested: vi.fn(), hidden: vi.fn(), clearHidden: vi.fn(), forgetRequests: vi.fn() };
  const discover = { requireAccess: vi.fn() };
  const discoverRepository = { setDismissal: vi.fn() };
  const newReleases = {
    defaultRequestFormats: vi.fn(),
    hasDestination: vi.fn(),
    fileFromDiscover: vi.fn(),
    recordFromDiscover: vi.fn(),
    setState: vi.fn(),
    showWork: vi.fn(),
    dismissedReleases: vi.fn(),
  };
  const bookRequests = { getOne: vi.fn(), cancel: vi.fn(), unsubscribe: vi.fn() };
  const libraries = { findAll: vi.fn() };
  let service: DiscoverHubService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    newReleases.defaultRequestFormats.mockResolvedValue(['ebook', 'audiobook']);
    newReleases.hasDestination.mockResolvedValue(true);
    libraries.findAll.mockResolvedValue([{ id: 1, name: 'Books', folders: [{ path: '/secret' }] }]);
    service = new DiscoverHubService(
      repository as unknown as DiscoverHubRepository,
      discover as unknown as DiscoverService,
      discoverRepository as unknown as DiscoverRepository,
      newReleases as unknown as NewReleasesService,
      bookRequests as unknown as BookRequestService,
      libraries as unknown as LibraryService,
    );
  });

  it('files a suggestion in the default formats, with its real cover and Audible id', async () => {
    newReleases.fileFromDiscover.mockResolvedValue([
      { format: 'ebook', requestId: 7 },
      { format: 'audiobook', requestId: 8 },
    ]);
    await expect(service.request(reader, { work, releaseDate: '2027-02-01' })).resolves.toEqual({
      outcome: 'requested',
      requested: ['ebook', 'audiobook'],
      requestIds: [7, 8],
    });
    expect(newReleases.fileFromDiscover).toHaveBeenCalledWith(
      reader,
      expect.objectContaining({
        title: 'One',
        seriesName: 'The Saga',
        seriesIndex: 2.5,
        coverUrl: 'https://m.media-amazon.com/images/I/51abc._SL500_.jpg',
        ebookDate: null,
        audiobookDate: '2027-02-01',
        sources: [expect.objectContaining({ source: 'audible', asin: 'B0AUDIO001' })],
      }),
      ['ebook', 'audiobook'],
      { libraryId: undefined },
    );
  });

  it('sends back the choices when the book has nowhere to go or the request is refused', async () => {
    newReleases.hasDestination.mockResolvedValueOnce(false);
    const choice = { outcome: 'choose', formats: ['ebook'], libraries: [{ id: 1, name: 'Books' }] };
    await expect(service.request(reader, { work, formats: ['ebook'] })).resolves.toEqual({ ...choice, reason: 'SUBMIT_DESTINATION_REQUIRED' });
    expect(newReleases.fileFromDiscover).not.toHaveBeenCalled();

    newReleases.fileFromDiscover.mockRejectedValueOnce(new ConflictException({ code: 'SUBMIT_FORMAT_LOCKED', message: 'no' }));
    await expect(service.request(reader, { work, formats: ['ebook'] })).resolves.toEqual({ ...choice, reason: 'SUBMIT_FORMAT_LOCKED' });

    newReleases.fileFromDiscover.mockRejectedValueOnce(new Error('database down'));
    await expect(service.request(reader, { work, formats: ['ebook'] })).rejects.toThrow('database down');
  });

  it('refuses somebody who may not use Discover', async () => {
    discover.requireAccess.mockRejectedValue(new ForbiddenException());
    await expect(service.request(reader, { work })).rejects.toThrow(ForbiddenException);
    expect(newReleases.fileFromDiscover).not.toHaveBeenCalled();
  });

  it('lists an ebook and audiobook asked for together as one book', async () => {
    repository.requested.mockResolvedValue([
      row(8, { companionRequestId: 7 }),
      row(7, { companionRequestId: 8, mediaKind: 'ebook', status: 'available', coverUrl: 'https://img.example/one.jpg' }),
      row(5, { title: 'Two', userId: 4, fulfillerUserId: 3 }),
    ]);
    const page = await service.requested(reader);
    expect(page).toMatchObject({
      total: 2,
      books: [
        {
          title: 'One',
          coverUrl: 'https://img.example/one.jpg',
          requests: [
            { id: 7, mediaKind: 'ebook', canCancel: false },
            { id: 8, mediaKind: 'audiobook', canCancel: true },
          ],
        },
        { title: 'Two', requests: [{ id: 5, canCancel: false }] },
      ],
    });
    expect(page.nextOffset).toBeUndefined();
  });

  it('cancels own requests, leaves other people’s, and reports the rest', async () => {
    bookRequests.getOne.mockResolvedValueOnce({ userId: 3 }).mockResolvedValueOnce({ userId: 4 }).mockRejectedValueOnce(new NotFoundException());
    await expect(service.cancel(reader, [1, 2, 3, 1])).resolves.toEqual({ cancelled: [1, 2], failed: [3] });
    expect(bookRequests.cancel).toHaveBeenCalledExactlyOnceWith(1, reader);
    expect(bookRequests.unsubscribe).toHaveBeenCalledExactlyOnceWith(2, reader);
    expect(repository.forgetRequests).toHaveBeenCalledWith(3, [1, 2]);
  });

  it('lists requests filed with the form, unless the reader may not see one', async () => {
    bookRequests.getOne.mockResolvedValue({ userId: 3 });
    await service.record(reader, [4, 5, 4]);
    expect(newReleases.recordFromDiscover).toHaveBeenCalledExactlyOnceWith(reader, [4, 5]);
    bookRequests.getOne.mockRejectedValueOnce(new NotFoundException());
    await expect(service.record(reader, [6])).rejects.toThrow(NotFoundException);
    expect(newReleases.recordFromDiscover).toHaveBeenCalledTimes(1);
  });

  it('lists only the hidden books of the shelves the reader may open', async () => {
    repository.hidden.mockResolvedValue({ rows: [], total: 0 });
    await service.hidden(reader);
    expect(repository.hidden).toHaveBeenLastCalledWith(3, { works: true, releases: true }, 0, 50);

    discover.requireAccess.mockRejectedValue(new ForbiddenException());
    await service.hidden(reader, 50);
    expect(repository.hidden).toHaveBeenLastCalledWith(3, { works: false, releases: true }, 50, 50);
    await expect(service.restoreHidden(reader, `work:${HASH}`)).rejects.toThrow(NotFoundException);
  });

  it('shows a hidden book from either shelf in one shape, and shows it again', async () => {
    repository.hidden.mockResolvedValue({
      total: 60,
      rows: [
        { kind: 'work', ref: HASH, reason: 'read', hiddenAt: new Date(0), work, release: null },
        {
          kind: 'release',
          ref: '9',
          reason: 'hidden',
          hiddenAt: new Date(0),
          work: null,
          release: { title: 'Two', authors: ['Jane Writer'], seriesName: 'The Saga', seriesIndex: 3, coverUrl: null },
        },
      ],
    });
    await expect(service.hidden(reader)).resolves.toMatchObject({
      total: 60,
      nextOffset: 50,
      books: [
        { key: `work:${HASH}`, title: 'One', seriesIndex: '2.5', reason: 'read' },
        { key: 'release:9', workKey: 'two|jane writer', seriesIndex: '3' },
      ],
    });
    await service.restoreHidden(reader, 'release:9');
    expect(newReleases.setState).toHaveBeenCalledWith(reader, 9, null);
    await service.restoreHidden(reader, `work:${HASH}`);
    expect(discoverRepository.setDismissal).toHaveBeenCalledWith(3, HASH, null);
    expect(newReleases.showWork).toHaveBeenCalledWith(3, HASH);
  });

  it('restores everything, naming the releases when only Coming soon is open', async () => {
    await service.clearHidden(reader);
    expect(repository.clearHidden).toHaveBeenLastCalledWith(3, { works: true, releases: true }, []);

    discover.requireAccess.mockRejectedValue(new ForbiddenException());
    newReleases.dismissedReleases.mockResolvedValue([{ id: 9, workHash: HASH }]);
    await service.clearHidden(reader);
    expect(repository.clearHidden).toHaveBeenLastCalledWith(3, { works: false, releases: true }, [HASH]);
  });
});
