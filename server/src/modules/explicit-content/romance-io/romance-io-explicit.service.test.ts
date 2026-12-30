import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookChangesService } from '../../../common/book-changes/book-changes.service';
import type { AppSettingsService } from '../../app-settings/app-settings.service';
import type { BookFolderFilesService } from '../../file-write/folder-files/book-folder-files.service';
import { HttpProviderError, type HttpProviderClient } from '../../metadata-http-provider/http-provider.client';
import type { MetadataHttpProviderCatalog } from '../../metadata-http-provider/metadata-http-provider.catalog';
import type { RomanceIoChecksRepository, RomanceIoDueBook } from './romance-io-checks.repository';
import { RomanceIoExplicitService } from './romance-io-explicit.service';

const book = (over: Partial<RomanceIoDueBook> = {}): RomanceIoDueBook => ({
  bookId: 5,
  title: 'Velvet Nights: A Novel',
  authors: ['Mara Quill'],
  romanceIoId: null,
  ...over,
});
const answer = (spice: string | null, over: Record<string, unknown> = {}) => ({
  matches: [{ providerId: 'rio1', title: 'Velvet Nights', authors: ['Mara Quill'], genres: spice ? [spice] : ['Romance'] }],
  ...over,
});
const EXPLICIT = 'Spice: 4/5 - Explicit open door';

describe('RomanceIoExplicitService', () => {
  const repository = { findDue: vi.fn(), save: vi.fn(), markBook: vi.fn(), applyLevel: vi.fn(), counts: vi.fn() };
  const client = { search: vi.fn(), lookup: vi.fn() };
  const settings = { getValue: vi.fn(), setValue: vi.fn() };
  const folderFiles = { schedule: vi.fn() };
  const bookChanges = { notify: vi.fn() };
  const provider = { key: 'romanceio', target: { key: 'romanceio', timeoutMs: 5_000 } };
  let active: unknown[];
  let changed: () => void;
  let service: RomanceIoExplicitService;

  beforeEach(() => {
    vi.resetAllMocks();
    active = [{ key: 'other' }, provider];
    repository.findDue.mockResolvedValue([]);
    repository.save.mockResolvedValue(true);
    repository.markBook.mockResolvedValue(true);
    repository.counts.mockResolvedValue({ checked: 1, total: 3, marked: 1 });
    settings.getValue.mockResolvedValue(null);
    const unsubscribe = vi.fn();
    const catalog = {
      active: () => active,
      onChange: (listener: () => void) => {
        changed = listener;
        return unsubscribe;
      },
    };
    service = new RomanceIoExplicitService(
      repository as unknown as RomanceIoChecksRepository,
      catalog as unknown as MetadataHttpProviderCatalog,
      client as unknown as HttpProviderClient,
      settings as unknown as AppSettingsService,
      folderFiles as unknown as BookFolderFilesService,
      bookChanges as unknown as BookChangesService,
    );
    (service as unknown as { pauseMs: number }).pauseMs = 0;
  });

  afterEach(() => vi.useRealTimers());

  async function pass(...books: RomanceIoDueBook[]) {
    repository.findDue.mockResolvedValueOnce(books);
    service.runScheduled();
    await service.whenIdle();
  }

  it('marks a book at the default level and passes the change on', async () => {
    client.search.mockResolvedValue(answer(EXPLICIT));
    await pass(book());

    const [target, query] = client.search.mock.calls[0] as [{ timeoutMs: number }, URLSearchParams];
    expect(target.timeoutMs).toBe(20_000);
    expect(Object.fromEntries(query)).toEqual({ query: 'Velvet Nights', author: 'Mara Quill', limit: '2', mediaType: 'book' });
    expect(repository.save).toHaveBeenCalledWith({ bookId: 5, outcome: 'level', romanceIoId: 'rio1', level: 4, label: 'Explicit open door' });
    expect(repository.markBook).toHaveBeenCalledWith(5, 4);
    expect(folderFiles.schedule).toHaveBeenCalledExactlyOnceWith(5);
    expect(bookChanges.notify).toHaveBeenCalledExactlyOnceWith({ bookIds: [5] });
  });

  it('saves a lower level without marking the book', async () => {
    client.search.mockResolvedValue(answer('Spice: 3/5 - Open door'));
    await pass(book());
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'level', level: 3 }));
    expect(repository.markBook).not.toHaveBeenCalled();
  });

  it('says nothing about a book that something else decided meanwhile', async () => {
    client.search.mockResolvedValue(answer(EXPLICIT));
    repository.markBook.mockResolvedValue(false);
    await pass(book());
    expect(bookChanges.notify).not.toHaveBeenCalled();
  });

  it.each([
    ['another book', { matches: [{ providerId: 'x', title: 'Velvet Days', authors: ['Mara Quill'] }] }, 'no_match'],
    ['a book without a level', answer(null), 'no_level'],
    ['a search cut short', answer(null, { partial: true }), 'failed'],
    ['an answer that is not a search result', { nope: 1 }, 'failed'],
  ])('records %s', async (_, body, outcome) => {
    client.search.mockResolvedValue(body);
    await pass(book());
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ bookId: 5, outcome }));
    expect(repository.markBook).not.toHaveBeenCalled();
  });

  it('asks for a known Romance.io id directly, and searches when it is gone', async () => {
    client.lookup.mockResolvedValueOnce(answer(EXPLICIT).matches[0]).mockResolvedValueOnce(null);
    client.search.mockResolvedValue(answer(EXPLICIT));
    await pass(book({ romanceIoId: 'rio1' }), book({ bookId: 6, romanceIoId: 'gone' }));
    expect(client.lookup.mock.calls.map((call: unknown[]) => call[1])).toEqual(['rio1', 'gone']);
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(repository.markBook.mock.calls).toEqual([
      [5, 4],
      [6, 4],
    ]);
  });

  it('waits after five books in a row without an answer, and says so', async () => {
    client.search.mockRejectedValue(new HttpProviderError('failed', 'answered 502', 502));
    await pass(...Array.from({ length: 8 }, (_, index) => book({ bookId: index + 1 })));
    expect(client.search).toHaveBeenCalledTimes(5);
    await expect(service.status()).resolves.toMatchObject({ active: true, waiting: true });

    service.runScheduled();
    await service.whenIdle();
    expect(client.search).toHaveBeenCalledTimes(5);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 60 * 60 * 1000 });
    await pass(book());
    expect(client.search).toHaveBeenCalledTimes(6);
  });

  it('stops at once when Romance.io asks for a break, leaving the book for later', async () => {
    client.search.mockRejectedValue(new HttpProviderError('throttled', 'answered 429', 429, 30));
    await pass(book(), book({ bookId: 6 }));
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(repository.save).not.toHaveBeenCalled();
    await expect(service.status()).resolves.toMatchObject({ waiting: true });
  });

  it('checks nothing while Romance.io is off or the level is Off', async () => {
    settings.getValue.mockResolvedValue('0');
    await pass(book());
    active = [];
    await pass(book());
    expect(client.search).not.toHaveBeenCalled();
    await expect(service.status()).resolves.toEqual({ fromLevel: 0, active: false, waiting: false, checked: 1, total: 3, marked: 1 });
  });

  it('starts with the server and when Romance.io is switched on, not on every provider change', async () => {
    service.onApplicationBootstrap();
    await service.whenIdle();
    changed();
    await service.whenIdle();
    expect(repository.findDue).toHaveBeenCalledTimes(1);

    active = [];
    changed();
    active = [provider];
    changed();
    await service.whenIdle();
    expect(repository.findDue).toHaveBeenCalledTimes(2);
  });

  it('starts nothing once the server is stopping', async () => {
    service.onApplicationBootstrap();
    await service.whenIdle();
    service.onModuleDestroy();
    await pass(book());
    expect(client.search).not.toHaveBeenCalled();
  });

  it('applies a new level to the books already read', async () => {
    repository.applyLevel.mockResolvedValue({ marked: [7], cleared: [8] });
    await service.setLevel(3, 1);
    expect(settings.setValue).toHaveBeenCalledWith('romance_io_explicit_from', '3');
    expect(repository.applyLevel).toHaveBeenCalledWith(3);
    expect(folderFiles.schedule.mock.calls).toEqual([[7], [8]]);
    expect(bookChanges.notify).toHaveBeenCalledWith({ bookIds: [7, 8] });

    repository.applyLevel.mockResolvedValue({ marked: [], cleared: [] });
    await service.setLevel(0, 1);
    expect(repository.applyLevel).toHaveBeenLastCalledWith(null);
    await service.whenIdle();
  });

  it('passes on a level that could not be applied', async () => {
    repository.applyLevel.mockRejectedValue(new Error('db down'));
    await expect(service.setLevel(3, 1)).rejects.toThrow('db down');
  });
});
