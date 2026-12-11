import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import { BookFolderFilesService } from '../file-write/folder-files/book-folder-files.service';
import { NotificationService } from '../notification/notification.service';
import { ExplicitContentRepository } from './explicit-content.repository';
import { ExplicitContentService } from './explicit-content.service';

const user = { id: 3, isSuperuser: false, permissions: [] } as unknown as RequestUser;
const updatedAt = new Date('2026-12-11T12:00:00Z');

describe('ExplicitContentService', () => {
  let service: ExplicitContentService;
  const repository = { find: vi.fn(), setManual: vi.fn(), markScanned: vi.fn(), titles: vi.fn(), flaggedFile: vi.fn(), reviewers: vi.fn() };
  const notifications = { notify: vi.fn() };
  const books = { verifyBookAccess: vi.fn() };
  const folderFiles = { schedule: vi.fn() };
  const bookChanges = { notify: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.reviewers.mockResolvedValue([1]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        ExplicitContentService,
        { provide: ExplicitContentRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: BookFolderFilesService, useValue: folderFiles },
        { provide: NotificationService, useValue: notifications },
        { provide: BookChangesService, useValue: bookChanges },
      ],
    }).compile();
    service = moduleRef.get(ExplicitContentService);
  });

  it('reports a book nothing has marked as not explicit, with no source', async () => {
    repository.find.mockResolvedValue(null);
    await expect(service.info(5, user)).resolves.toEqual({ explicit: false, source: null, updatedAt: null });
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user);
  });

  it('reports who marked the book', async () => {
    repository.find.mockResolvedValue({ bookId: 5, explicit: true, source: 'scene_skip', fileId: 8, updatedAt });
    await expect(service.info(5, user)).resolves.toEqual({ explicit: true, source: 'scene_skip', updatedAt: '2026-12-11T12:00:00.000Z' });
  });

  it("saves a person's choice for an editor of the book, and rewrites the folder's metadata.json", async () => {
    repository.setManual.mockResolvedValue({ bookId: 5, explicit: false, source: 'manual', fileId: null, updatedAt });
    await expect(service.set(5, false, user)).resolves.toMatchObject({ explicit: false, source: 'manual' });
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user, 'editor');
    expect(repository.setManual).toHaveBeenCalledWith(5, false);
    expect(folderFiles.schedule).toHaveBeenCalledWith(5);
    expect(bookChanges.notify).toHaveBeenCalledWith({ bookIds: [5] });
  });

  it('changes nothing for someone who cannot edit the book', async () => {
    books.verifyBookAccess.mockRejectedValue(new ForbiddenException());
    await expect(service.set(5, true, user)).rejects.toThrow(ForbiddenException);
    expect(repository.setManual).not.toHaveBeenCalled();
  });

  it('rewrites metadata.json only for the books a scan newly marked', async () => {
    repository.markScanned.mockResolvedValue([5]);
    repository.titles.mockResolvedValue(new Map());
    const files = [
      { bookId: 5, fileId: 8 },
      { bookId: 6, fileId: 9 },
    ];
    await expect(service.markScanned(files)).resolves.toEqual([5]);
    expect(repository.markScanned).toHaveBeenCalledWith(files);
    expect(folderFiles.schedule).toHaveBeenCalledExactlyOnceWith(5);
    expect(bookChanges.notify).toHaveBeenCalledExactlyOnceWith({ bookIds: [5] });
  });

  it('asks the admins to review each newly marked book, linking to Edit Metadata', async () => {
    repository.markScanned.mockResolvedValue([5]);
    repository.titles.mockResolvedValue(new Map([[5, 'Midnight Contract']]));
    await service.markScanned([{ bookId: 5, fileId: 8 }]);
    expect(notifications.notify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: 'explicit_needs_review',
        title: 'Check the explicit flag on Midnight Contract',
        actionUrl: '/book/5?tab=edit',
        scope: { kind: 'users', userIds: [1] },
      }),
    );
  });

  it('sends no notice when nothing new was marked, and keeps the marks when a notice fails', async () => {
    repository.markScanned.mockResolvedValue([]);
    await service.markScanned([{ bookId: 5, fileId: 8 }]);
    expect(notifications.notify).not.toHaveBeenCalled();
    expect(bookChanges.notify).not.toHaveBeenCalled();

    repository.markScanned.mockResolvedValue([6]);
    repository.titles.mockRejectedValue(new Error('db down'));
    await expect(service.markScanned([{ bookId: 6, fileId: 9 }])).resolves.toEqual([6]);
  });

  it('still tells the admins about the other books when one notice fails, and keeps long titles short', async () => {
    const long = 'A'.repeat(400);
    repository.markScanned.mockResolvedValue([5, 6]);
    repository.titles.mockResolvedValue(
      new Map([
        [5, 'Midnight Contract'],
        [6, long],
      ]),
    );
    notifications.notify.mockRejectedValueOnce(new Error('insert failed')).mockResolvedValue(undefined);
    await service.markScanned([
      { bookId: 5, fileId: 8 },
      { bookId: 6, fileId: 9 },
    ]);
    expect(notifications.notify).toHaveBeenCalledTimes(2);
    const second = notifications.notify.mock.calls[1][0] as { title: string; meta: { bookTitle: string } };
    expect(second.title.length).toBeLessThanOrEqual(255);
    expect(second.meta.bookTitle).toBe(long);
  });

  it('names the file whose scan marked the book, for the review', async () => {
    repository.flaggedFile.mockResolvedValue(8);
    await expect(service.flaggedFile(5)).resolves.toBe(8);
  });

  it('sends no notice when nobody who can see the book reviews metadata', async () => {
    repository.markScanned.mockResolvedValue([5]);
    repository.titles.mockResolvedValue(new Map([[5, 'Midnight Contract']]));
    repository.reviewers.mockResolvedValue([]);
    await service.markScanned([{ bookId: 5, fileId: 8 }]);
    expect(repository.reviewers).toHaveBeenCalledWith(5);
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
