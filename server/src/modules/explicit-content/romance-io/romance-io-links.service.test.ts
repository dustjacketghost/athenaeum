import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../../common/types/request-user';
import type { BookService } from '../../book/book.service';
import type { LibraryService } from '../../library/library.service';
import { IgnoreRomanceIoBooksDto, ListRomanceIoLinksDto } from '../dto/romance-io-links.dto';
import type { RomanceIoExplicitService } from './romance-io-explicit.service';
import type { RomanceIoLinksRepository } from './romance-io-links.repository';
import { RomanceIoLinksService, romanceIoIdFrom } from './romance-io-links.service';

const ID = '5f0c1a2b3c4d5e6f7a8b9c0d';
const filters = { hideExplicit: true };
const user = { id: 7, isSuperuser: false, contentFilters: filters } as unknown as RequestUser;

describe('romanceIoIdFrom', () => {
  it.each([
    [ID, ID],
    [` ${ID.toUpperCase()} `, ID],
    [`https://www.romance.io/books/${ID}/velvet-nights-mara-quill`, ID],
    [`romance.io/books/${ID}?utm=1`, ID],
    [`https://www.romance.io/authors/${ID}/mara-quill`, null],
    [`https://elsewhere.test/www.romance.io/books/${ID}`, null],
    [`https://www.romance.io/books/${ID}00`, null],
    ['Velvet Nights', null],
  ])('reads %s', (input, expected) => {
    expect(romanceIoIdFrom(input)).toBe(expected);
  });
});

describe('RomanceIoLinksService', () => {
  const repository = { count: vi.fn(), find: vi.fn(), setIgnored: vi.fn() };
  const romanceIo = {
    active: true,
    urlOf: (id: string) => `https://www.romance.io/books/${id}`,
    search: vi.fn(),
    read: vi.fn(),
    saveChosen: vi.fn(),
  };
  const books = { verifyBookAccess: vi.fn(), updateMetadata: vi.fn() };
  const libraries = { findAccessibleLibraryIds: vi.fn(), findEditableLibraryIds: vi.fn() };
  const service = new RomanceIoLinksService(
    repository as unknown as RomanceIoLinksRepository,
    romanceIo as unknown as RomanceIoExplicitService,
    books as unknown as BookService,
    libraries as unknown as LibraryService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    libraries.findAccessibleLibraryIds.mockResolvedValue([1, 2]);
    libraries.findEditableLibraryIds.mockResolvedValue([1]);
  });

  it('gives back the last page when the one asked for is gone', async () => {
    repository.count.mockResolvedValue({ review: 26, linked: 0, ignored: 0 });
    const checkedAt = new Date('2026-12-31T10:00:00Z');
    repository.find.mockResolvedValue([
      { bookId: 5, title: 'Owls', authorName: 'Theo', ageGroupId: 2, check: { outcome: 'no_match', romanceIoId: null, level: null, checkedAt } },
    ]);
    const page = await service.list({ view: 'review', page: 9, q: 'owl' }, user);
    expect(repository.find).toHaveBeenCalledWith(
      { libraryIds: [1, 2], contentFilters: filters },
      'review',
      expect.objectContaining({ q: 'owl' }),
      25,
      25,
    );
    expect(page).toMatchObject({ page: 2, active: true });
    expect(page.items).toEqual([
      { bookId: 5, title: 'Owls', authorName: 'Theo', ageGroupId: 2, url: null, result: { state: 'no_match', checkedAt: checkedAt.toISOString() } },
    ]);
  });

  it('reads the book on Romance.io before saving its id', async () => {
    const record = { id: ID };
    const result = { state: 'no_level', checkedAt: 'now' };
    romanceIo.read.mockRejectedValueOnce(new Error('gone')).mockResolvedValue(record);
    romanceIo.saveChosen.mockResolvedValue(result);

    await expect(service.link(5, ID, user)).rejects.toThrow('gone');
    expect(books.updateMetadata).not.toHaveBeenCalled();
    await expect(service.link(5, ID, user)).resolves.toBe(result);
    expect(books.verifyBookAccess).toHaveBeenCalledWith(5, user, 'editor');
    expect(books.updateMetadata).toHaveBeenCalledExactlyOnceWith(5, { externalProviderIds: { romanceio: ID } }, user);
    expect(romanceIo.saveChosen).toHaveBeenCalledWith(5, record);
    await expect(service.link(5, 'Velvet Nights', user)).rejects.toThrow('not a Romance.io book');
  });

  it('sets aside only books the person may edit', async () => {
    repository.setIgnored.mockResolvedValue(3);
    await expect(service.setIgnored({ ignored: true, filter: { ageGroupId: 2 } }, user)).resolves.toEqual({ changed: 3 });
    expect(repository.setIgnored).toHaveBeenCalledWith({ libraryIds: [1], contentFilters: filters }, true, { filter: { ageGroupId: 2 } });
    await service.setIgnored({ ignored: false, bookIds: [5] }, user);
    expect(repository.setIgnored).toHaveBeenLastCalledWith(expect.anything(), false, { bookIds: [5] });
  });

  it('needs books or a filter to set aside, never neither', async () => {
    const errors = async (body: object) => (await validate(plainToInstance(IgnoreRomanceIoBooksDto, body))).length;
    await expect(errors({ ignored: true, bookIds: [1] })).resolves.toBe(0);
    await expect(errors({ ignored: true, filter: {} })).resolves.toBe(0);
    await expect(errors({ ignored: true, filter: null })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true, bookIds: null, filter: null })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true, filter: [] })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true, filter: [{ q: 'owl' }] })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true, filter: {}, bookIds: ['x'] })).resolves.toBeGreaterThan(0);
    await expect(errors({ ignored: true, bookIds: [] })).resolves.toBeGreaterThan(0);
    await expect(validate(plainToInstance(ListRomanceIoLinksDto, { view: 'review', page: '2', ageGroupId: '3' }))).resolves.toHaveLength(0);
  });
});
