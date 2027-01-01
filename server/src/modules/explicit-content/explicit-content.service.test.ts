import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EMPTY_CONTENT_FILTER_RULES } from '@bookorbit/types';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import { BookFolderFilesService } from '../file-write/folder-files/book-folder-files.service';
import { NotificationService } from '../notification/notification.service';
import { ExplicitContentRepository } from './explicit-content.repository';
import { ExplicitContentService } from './explicit-content.service';
import { RomanceIoExplicitService } from './romance-io/romance-io-explicit.service';

const user = { id: 3, isSuperuser: false, permissions: [] } as unknown as RequestUser;
const updatedAt = new Date('2026-12-11T12:00:00Z');

describe('ExplicitContentService', () => {
  let service: ExplicitContentService;
  const repository = {
    find: vi.fn(),
    setManual: vi.fn(),
    setManualMany: vi.fn(),
    visibleIds: vi.fn(),
    markScanned: vi.fn(),
    clearScanned: vi.fn(),
    titles: vi.fn(),
    flaggedFile: vi.fn(),
    reviewers: vi.fn(),
  };
  const notifications = { notify: vi.fn() };
  const books = { verifyBookAccess: vi.fn(), resolveSelectionToIds: vi.fn() };
  const folderFiles = { schedule: vi.fn() };
  const bookChanges = { notify: vi.fn() };
  const romanceIo = { resultFor: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    romanceIo.resultFor.mockResolvedValue(null);
    repository.reviewers.mockResolvedValue([1]);
    repository.visibleIds.mockImplementation((ids: number[]) => Promise.resolve(new Set(ids)));
    const moduleRef = await Test.createTestingModule({
      providers: [
        ExplicitContentService,
        { provide: ExplicitContentRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: BookFolderFilesService, useValue: folderFiles },
        { provide: NotificationService, useValue: notifications },
        { provide: BookChangesService, useValue: bookChanges },
        { provide: RomanceIoExplicitService, useValue: romanceIo },
      ],
    }).compile();
    service = moduleRef.get(ExplicitContentService);
  });

  it('reports a book nothing has marked as not explicit, with no source', async () => {
    repository.find.mockResolvedValue(null);
    await expect(service.info(5, user)).resolves.toEqual({ explicit: false, source: null, updatedAt: null, romanceIo: null });
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user);
  });

  it('reports who marked the book', async () => {
    repository.find.mockResolvedValue({ bookId: 5, explicit: true, source: 'scene_skip', fileId: 8, updatedAt });
    await expect(service.info(5, user)).resolves.toEqual({
      explicit: true,
      source: 'scene_skip',
      updatedAt: '2026-12-11T12:00:00.000Z',
      romanceIo: null,
    });
  });

  it("gives Romance.io's result whoever decided, also after a save", async () => {
    const result = { state: 'level', level: 2, label: 'Behind closed doors', checkedAt: '2026-12-31T00:00:00.000Z' };
    romanceIo.resultFor.mockResolvedValue(result);
    repository.find.mockResolvedValue(null);
    await expect(service.info(5, user)).resolves.toMatchObject({ source: null, romanceIo: result });

    repository.setManual.mockResolvedValue({ bookId: 5, explicit: true, source: 'manual', fileId: null, updatedAt });
    await expect(service.set(5, true, user)).resolves.toMatchObject({ source: 'manual', romanceIo: result });
  });

  it("saves a person's choice for an editor of the book, and rewrites the folder's metadata.json", async () => {
    repository.setManual.mockResolvedValue({ bookId: 5, explicit: false, source: 'manual', fileId: null, updatedAt });
    await expect(service.set(5, false, user)).resolves.toMatchObject({ explicit: false, source: 'manual' });
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user, 'editor');
    expect(repository.setManual).toHaveBeenCalledWith(5, false);
    expect(folderFiles.schedule).toHaveBeenCalledWith(5);
    expect(bookChanges.notify).toHaveBeenCalledWith({ bookIds: [5] });
  });

  it("lets a Book Dock file joining a book keep the book's own manual decision", async () => {
    repository.find.mockResolvedValue({ bookId: 5, explicit: false, source: 'manual', fileId: null, updatedAt });
    await expect(service.setFromBookDock(5, true, true)).resolves.toBe(false);
    expect(repository.setManual).not.toHaveBeenCalled();

    repository.find.mockResolvedValue({ bookId: 5, explicit: true, source: 'scene_skip', fileId: 8, updatedAt });
    await expect(service.setFromBookDock(5, true, true)).resolves.toBe(true);
    expect(repository.setManual).toHaveBeenCalledWith(5, true);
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

  it('rewrites metadata.json for the books a scan cleared, and changes nothing when none were', async () => {
    const files = [{ bookId: 5, fileId: 8, scannedAt: new Date('2026-12-21T10:00:00Z') }];
    repository.clearScanned.mockResolvedValue([5]);
    await expect(service.clearScanned(files)).resolves.toEqual([5]);
    expect(repository.clearScanned).toHaveBeenCalledWith(files);
    expect(folderFiles.schedule).toHaveBeenCalledExactlyOnceWith(5);
    expect(bookChanges.notify).toHaveBeenCalledExactlyOnceWith({ bookIds: [5] });
    expect(notifications.notify).not.toHaveBeenCalled();

    vi.clearAllMocks();
    repository.clearScanned.mockResolvedValue([]);
    await expect(service.clearScanned(files)).resolves.toEqual([]);
    expect(folderFiles.schedule).not.toHaveBeenCalled();
    expect(bookChanges.notify).not.toHaveBeenCalled();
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
  it('marks every selected book the person can edit, and rewrites metadata.json only for the ones that changed', async () => {
    books.resolveSelectionToIds.mockResolvedValue([5, 6, 7]);
    repository.setManualMany.mockResolvedValue([5, 7]);
    await expect(service.setMany({ bookIds: [5, 6, 7] }, true, user)).resolves.toEqual({ changed: 2 });
    expect(books.resolveSelectionToIds).toHaveBeenCalledWith({ bookIds: [5, 6, 7] }, user, 'editor');
    expect(repository.setManualMany).toHaveBeenCalledWith([5, 6, 7], true);
    expect(folderFiles.schedule.mock.calls).toEqual([[5], [7]]);
    expect(bookChanges.notify).toHaveBeenCalledExactlyOnceWith({ bookIds: [5, 7] });
  });

  it('sends no change notice when every selected book was already set that way', async () => {
    books.resolveSelectionToIds.mockResolvedValue([5]);
    repository.setManualMany.mockResolvedValue([]);
    await expect(service.setMany({ bookIds: [5] }, false, user)).resolves.toEqual({ changed: 0 });
    expect(bookChanges.notify).not.toHaveBeenCalled();
    expect(folderFiles.schedule).not.toHaveBeenCalled();
  });

  it("changes nothing when the selection holds a book the person's content filters hide", async () => {
    const blocked = { ...user, contentFilters: { ...EMPTY_CONTENT_FILTER_RULES, hideExplicit: true } } as RequestUser;
    books.resolveSelectionToIds.mockResolvedValue([5, 6]);
    repository.visibleIds.mockResolvedValue(new Set([5]));
    await expect(service.setMany({ bookIds: [5, 6] }, false, blocked)).rejects.toThrow(NotFoundException);
    expect(repository.visibleIds).toHaveBeenCalledWith([5, 6], blocked.contentFilters);
    expect(repository.setManualMany).not.toHaveBeenCalled();
  });

  it('lets a superuser change books whatever their content filters say', async () => {
    const superuser = { ...user, isSuperuser: true, contentFilters: { ...EMPTY_CONTENT_FILTER_RULES, hideExplicit: true } } as RequestUser;
    books.resolveSelectionToIds.mockResolvedValue([5]);
    repository.setManualMany.mockResolvedValue([5]);
    await service.setMany({ bookIds: [5] }, false, superuser);
    expect(repository.visibleIds).toHaveBeenCalledWith([5], null);
  });

  it('changes nothing when the selection holds a book the person cannot edit', async () => {
    books.resolveSelectionToIds.mockRejectedValue(new ForbiddenException());
    await expect(service.setMany({ bookIds: [5] }, true, user)).rejects.toThrow(ForbiddenException);
    expect(repository.setManualMany).not.toHaveBeenCalled();
  });

  it('passes on a failed save', async () => {
    books.resolveSelectionToIds.mockResolvedValue([5]);
    repository.setManualMany.mockRejectedValue(new Error('db down'));
    await expect(service.setMany({ bookIds: [5] }, true, user)).rejects.toThrow('db down');
    expect(bookChanges.notify).not.toHaveBeenCalled();
  });
});
