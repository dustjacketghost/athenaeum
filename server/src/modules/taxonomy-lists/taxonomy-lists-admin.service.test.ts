import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { TaxonomyListsAdminService } from './taxonomy-lists-admin.service';

const user = { id: 1, isSuperuser: true } as never;
const metadataAdmin = { id: 2, isSuperuser: false } as never;

function makeService() {
  const snapshot = {
    genres: new Map([
      ['fantasy', 'Fantasy'],
      ['romance', 'Romance'],
    ]),
    tags: new Map([['witches', 'Witches']]),
    ageGroups: new Map([['young adult', 3]]),
    translations: new Map(),
  };
  const repository = {
    words: vi.fn().mockResolvedValue([]),
    translations: vi.fn().mockResolvedValue([]),
    addWord: vi.fn().mockImplementation((name: string, kind: string) => Promise.resolve({ id: 9, name, kind })),
    findWordByName: vi.fn().mockResolvedValue(null),
    findTranslationByWord: vi.fn().mockResolvedValue(null),
    saveTranslation: vi
      .fn()
      .mockImplementation((word: string, action: string, targets: string[]) => Promise.resolve({ id: 4, word, action, targets })),
    waitingBookIds: vi.fn().mockResolvedValue([11, 12]),
    waitingWord: vi.fn().mockResolvedValue('Cottagecore'),
    clearWaiting: vi.fn().mockResolvedValue(2),
  };
  const lists = {
    snapshot: vi.fn().mockResolvedValue(snapshot),
    invalidate: vi.fn(),
    isEnabled: vi.fn().mockResolvedValue(true),
  };
  const ageGroups = {
    list: vi.fn().mockResolvedValue([{ id: 3, name: 'Young Adult' }]),
    assignIfUnset: vi.fn().mockResolvedValue([11]),
  };
  const books = { bulkEditMetadata: vi.fn().mockResolvedValue({ updatedBooks: 2 }) };
  const service = new TaxonomyListsAdminService(repository as never, lists as never, ageGroups as never, books as never);
  return { service, repository, lists, ageGroups, books };
}

describe('TaxonomyListsAdminService', () => {
  it('will not add a word that is already an age group', async () => {
    const { service, repository } = makeService();
    await expect(service.addWord(' young  adult ', 'genre')).rejects.toBeInstanceOf(ConflictException);
    expect(repository.addWord).not.toHaveBeenCalled();
  });

  it('saves a translation with targets in their list spelling', async () => {
    const { service, repository } = makeService();
    const saved = await service.saveTranslation('Paranormal Romance', 'same', ['romance', 'WITCHES', 'Romance']);
    expect(repository.saveTranslation).toHaveBeenCalledWith('Paranormal Romance', 'same', ['Romance', 'Witches']);
    expect(saved.targets).toEqual(['Romance', 'Witches']);
  });

  it('refuses a translation for a list word or one pointing at an unknown word', async () => {
    const { service } = makeService();
    await expect(service.saveTranslation('Fantasy', 'drop', [])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.saveTranslation('Cosy', 'same', ['Nope'])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.saveTranslation('Cosy', 'same', [])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('adds a decided tag to the list and to every waiting book, then clears them', async () => {
    const { service, repository, lists, books } = makeService();
    const before = (await lists.snapshot()) as { tags: Map<string, string> };
    lists.snapshot.mockResolvedValueOnce(before).mockResolvedValue({
      ...before,
      tags: new Map([
        ['witches', 'Witches'],
        ['cottagecore', 'Cottagecore'],
      ]),
    });

    const result = await service.decide('cottagecore', { action: 'tag' }, user);

    expect(repository.addWord).toHaveBeenCalledWith('Cottagecore', 'tag');
    expect(lists.invalidate).toHaveBeenCalled();
    expect(books.bulkEditMetadata).toHaveBeenCalledWith([11, 12], expect.objectContaining({ tags: { mode: 'add', values: ['Cottagecore'] } }), user);
    expect(repository.clearWaiting).toHaveBeenCalledWith('cottagecore', [11, 12]);
    expect(result).toEqual({ booksUpdated: 2, cleared: 2 });
  });

  it('turns a word that means an age group into that age group on waiting books', async () => {
    const { service, repository, ageGroups, books } = makeService();
    repository.waitingWord.mockResolvedValue('Teen Fiction');

    const result = await service.decide('teen fiction', { action: 'same', targets: ['Young Adult'] }, user);

    expect(repository.saveTranslation).toHaveBeenCalledWith('Teen Fiction', 'same', ['Young Adult']);
    expect(books.bulkEditMetadata).not.toHaveBeenCalled();
    expect(ageGroups.assignIfUnset).toHaveBeenCalledWith([11, 12], 3);
    expect(result.booksUpdated).toBe(1);
  });

  it('keeps a pick-per-book rule when a word is dropped from the waiting list', async () => {
    const { service, repository, books } = makeService();
    repository.findTranslationByWord.mockResolvedValue({ id: 2, word: 'Cottagecore', action: 'pick', targets: ['Fantasy', 'Romance'] });

    await service.decide('cottagecore', { action: 'drop' }, user);

    expect(repository.saveTranslation).not.toHaveBeenCalled();
    expect(books.bulkEditMetadata).not.toHaveBeenCalled();
    expect(repository.clearWaiting).toHaveBeenCalledWith('cottagecore', [11, 12]);
  });

  it('only takes the named books off the list when skipping', async () => {
    const { service, repository } = makeService();
    repository.clearWaiting.mockResolvedValue(1);

    await expect(service.decide('cottagecore', { action: 'skip', bookIds: [12] }, user)).resolves.toEqual({ booksUpdated: 0, cleared: 1 });
    expect(repository.waitingBookIds).not.toHaveBeenCalled();
    expect(repository.clearWaiting).toHaveBeenCalledWith('cottagecore', [12]);
  });

  it('says so when nothing waits on the word', async () => {
    const { service, repository } = makeService();
    repository.waitingBookIds.mockResolvedValue([]);
    await expect(service.decide('cottagecore', { action: 'tag' }, user)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the waiting words to superusers, since they span every library', async () => {
    const { service, repository, books } = makeService();
    await expect(service.waiting(metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.waitingBooks('cottagecore', metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.decide('cottagecore', { action: 'tag' }, metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.addWord).not.toHaveBeenCalled();
    expect(books.bulkEditMetadata).not.toHaveBeenCalled();
  });

  it('refuses a decision that would file a word already on the other list', async () => {
    const { service, repository, books } = makeService();
    repository.waitingWord.mockResolvedValue('Witches');
    await expect(service.decide('witches', { action: 'genre' }, user)).rejects.toBeInstanceOf(ConflictException);
    expect(books.bulkEditMetadata).not.toHaveBeenCalled();
    expect(repository.clearWaiting).not.toHaveBeenCalled();
  });
});
