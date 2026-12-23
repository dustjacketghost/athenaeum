import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';

import type { RequestUser } from '../../common/types/request-user';
import type { BookFileOriginalRow } from '../../db/schema';
import { BookOriginalsController } from './book-originals.controller';
import { BookOriginalsRepository } from './book-originals.repository';
import { BookOriginalsService, type OriginalFile } from './book-originals.service';

const user = { id: 7 } as RequestUser;
const filedAt = new Date('2026-12-23T16:00:00Z');

function file(overrides: Partial<OriginalFile> = {}): OriginalFile {
  return {
    filedPath: '/library/Marsh/Hollow Tide.epub',
    fileName: 'hollow tide - l marsh.epub',
    folder: 'Ebooks/Marsh, L',
    format: 'epub',
    fileMetadata: { title: 'Hollow Tide' },
    absMetadata: null,
    ...overrides,
  };
}

function saved(overrides: Partial<BookFileOriginalRow> = {}): BookFileOriginalRow {
  return {
    bookFileId: 1,
    fileName: 'hollow tide - l marsh.epub',
    folder: 'Ebooks/Marsh, L',
    format: 'epub',
    searchName: null,
    fileMetadata: { title: 'Hollow Tide' },
    absMetadata: null,
    filedAt,
    ...overrides,
  };
}

describe('BookOriginalsService', () => {
  const repository = { findFileIdsByPath: vi.fn(), insert: vi.fn(), findByBookId: vi.fn() };
  const books = { verifyBookAccess: vi.fn() };
  const service = new BookOriginalsService(repository as never, books as never);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('saves each file under the row filing gave it, without chapters or covers', async () => {
    repository.findFileIdsByPath.mockResolvedValue(new Map([['/library/Marsh/Hollow Tide.epub', 12]]));
    await expect(
      service.record([
        file({ fileMetadata: { title: 'Hollow Tide', coverUrl: 'https://example.test/c.jpg', chapters: [] } }),
        file({ filedPath: '/library/gone.m4b', format: 'm4b' }),
      ]),
    ).resolves.toBe(1);
    expect(repository.insert).toHaveBeenCalledWith([
      {
        bookFileId: 12,
        fileName: 'hollow tide - l marsh.epub',
        folder: 'Ebooks/Marsh, L',
        format: 'epub',
        searchName: 'hollow tide - l marsh',
        fileMetadata: { title: 'Hollow Tide' },
        absMetadata: null,
      },
    ]);
  });

  it('finds an audiobook in many tracks by its folder, once', async () => {
    const tracks = ['CD 1', 'CD 2'].map((disc) =>
      file({
        fileName: '01.mp3',
        filedPath: `/library/${disc}/01.mp3`,
        format: 'mp3',
        folder: `Audio/HollowTide_Unabridged/${disc}`,
        fileMetadata: null,
      }),
    );
    repository.findFileIdsByPath.mockResolvedValue(new Map(tracks.map((track, index) => [track.filedPath, index + 1])));
    await service.record(tracks);
    const rows = repository.insert.mock.calls[0]![0] as BookFileOriginalRow[];
    expect(rows.map((row) => row.searchName)).toEqual(['HollowTide_Unabridged', null]);
  });

  it('lists one entry per format, with the tracks of an audiobook counted', async () => {
    repository.findByBookId.mockResolvedValue([
      saved({ absMetadata: { title: 'Hollow Tide (Audiobookshelf)' } }),
      saved({ bookFileId: 2, format: 'mp3', fileName: '01.mp3', folder: 'Audio/Hollow Tide/CD 1', fileMetadata: null }),
      saved({ bookFileId: 3, format: 'mp3', fileName: '02.mp3', folder: 'Audio/Hollow Tide/CD 2', fileMetadata: null }),
      saved({ bookFileId: 9, filedAt: new Date('2026-12-24T16:00:00Z'), folder: null, fileMetadata: null }),
    ]);
    const { items } = await service.list(5, user);
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user);
    expect(items).toMatchObject([
      {
        fileId: 1,
        fileCount: 1,
        folder: 'Ebooks/Marsh, L',
        filedAt: '2026-12-23T16:00:00.000Z',
        details: [
          { source: 'audiobookshelf', metadata: { title: 'Hollow Tide (Audiobookshelf)' } },
          { source: 'file', metadata: { title: 'Hollow Tide' } },
        ],
      },
      { fileId: 2, format: 'mp3', fileName: '01.mp3', fileCount: 2, folder: 'Audio/Hollow Tide', details: [] },
      { fileId: 9, fileCount: 1, folder: null },
    ]);
  });

  it('shows nothing of a book the user cannot see', async () => {
    books.verifyBookAccess.mockRejectedValue(new NotFoundException());
    await expect(service.list(5, user)).rejects.toThrow(NotFoundException);
    expect(repository.findByBookId).not.toHaveBeenCalled();
  });

  it('answers the current user', async () => {
    repository.findByBookId.mockResolvedValue([]);
    await expect(new BookOriginalsController(service).list(5, user)).resolves.toEqual({ items: [] });
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user);
  });
});

describe('BookOriginalsRepository', () => {
  it('asks nothing of the database without files', async () => {
    const repository = new BookOriginalsRepository({} as never);
    await expect(repository.findFileIdsByPath([])).resolves.toEqual(new Map());
    await expect(repository.insert([])).resolves.toBeUndefined();
  });

  it('keeps the first record of a file', async () => {
    const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const repository = new BookOriginalsRepository({ insert: () => ({ values }) } as never);
    await repository.insert([{ bookFileId: 1, fileName: 'a.epub' }]);
    expect(onConflictDoNothing).toHaveBeenCalledOnce();
  });
});
