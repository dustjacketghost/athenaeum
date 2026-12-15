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
    addWord: vi.fn().mockImplementation((name: string, kind: string, group: string | null = null) => Promise.resolve({ id: 9, name, kind, group })),
    updateWord: vi
      .fn()
      .mockImplementation((id: number, values: Record<string, unknown>) =>
        Promise.resolve({ id, name: 'Fantasy', kind: 'genre', group: null, ...values }),
      ),
    findWordByName: vi.fn().mockResolvedValue(null),
    findTranslationByWord: vi.fn().mockResolvedValue(null),
    saveTranslation: vi
      .fn()
      .mockImplementation((word: string, action: string, targets: string[]) => Promise.resolve({ id: 4, word, action, targets })),
    waitingBookIds: vi.fn().mockResolvedValue([11, 12]),
    waitingWord: vi.fn().mockResolvedValue('Cottagecore'),
    clearWaiting: vi.fn().mockResolvedValue(2),
    findWord: vi.fn().mockResolvedValue({ id: 5, name: 'Fantasy', kind: 'genre' }),
    translationsTargeting: vi.fn().mockResolvedValue([]),
    deleteWord: vi.fn().mockResolvedValue(true),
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
  const tidy = { applyDecision: vi.fn().mockResolvedValue({ changed: 2, blocked: [] }), tidyPage: vi.fn().mockResolvedValue({ scanned: 0 }) };
  const service = new TaxonomyListsAdminService(repository as never, lists as never, ageGroups as never, tidy as never);
  return { service, repository, lists, ageGroups, tidy };
}

describe('TaxonomyListsAdminService', () => {
  it('will not add a word that is already an age group', async () => {
    const { service, repository } = makeService();
    await expect(service.addWord(' young  adult ', 'genre')).rejects.toBeInstanceOf(ConflictException);
    expect(repository.addWord).not.toHaveBeenCalled();
  });

  it('files a new tag under a tidied group, and never gives a genre one', async () => {
    const { service, repository } = makeService();
    const tag = await service.addWord('Cottagecore', 'tag', '  Mood  &  style ');
    expect(repository.addWord).toHaveBeenLastCalledWith('Cottagecore', 'tag', 'Mood & style');
    expect(tag.group).toBe('Mood & style');
    await service.addWord('Western', 'genre', 'Themes');
    expect(repository.addWord).toHaveBeenLastCalledWith('Western', 'genre', null);
  });

  it('moves a tag between groups and drops the group when it becomes a genre', async () => {
    const { service, repository } = makeService();
    repository.findWord.mockResolvedValue({ id: 6, name: 'Witches', kind: 'tag', group: 'Creatures & magic' });
    await service.updateWord(6, { group: 'Themes' });
    expect(repository.updateWord).toHaveBeenLastCalledWith(6, { group: 'Themes' }, 'Witches');
    await service.updateWord(6, { group: '  ' });
    expect(repository.updateWord).toHaveBeenLastCalledWith(6, { group: null }, 'Witches');
    await service.updateWord(6, { kind: 'genre' });
    expect(repository.updateWord).toHaveBeenLastCalledWith(6, { kind: 'genre', group: null }, 'Witches');
  });

  it('will not delete a word that translations still point at', async () => {
    const { service, repository } = makeService();
    repository.translationsTargeting.mockResolvedValueOnce(['Magic']);
    await expect(service.deleteWord(5)).rejects.toBeInstanceOf(ConflictException);
    expect(repository.deleteWord).not.toHaveBeenCalled();
    await service.deleteWord(5);
    expect(repository.deleteWord).toHaveBeenCalledWith(5);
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
    const { service, repository, lists, tidy } = makeService();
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
    expect(tidy.applyDecision).toHaveBeenCalledWith([11, 12], 'cottagecore', ['Cottagecore'], 1);
    expect(repository.clearWaiting).toHaveBeenCalledWith('cottagecore', [11, 12]);
    expect(result).toEqual({ booksUpdated: 2, cleared: 2 });
  });

  it('keeps a book waiting when a lock held the decision back', async () => {
    const { service, repository, tidy } = makeService();
    tidy.applyDecision.mockResolvedValue({ changed: 1, blocked: [12] });

    await service.decide('cottagecore', { action: 'tag' }, user);

    expect(repository.clearWaiting).toHaveBeenCalledWith('cottagecore', [11]);
  });

  it('passes an age group target on to the waiting books', async () => {
    const { service, repository, tidy } = makeService();
    repository.waitingWord.mockResolvedValue('Teen Fiction');

    await service.decide('teen fiction', { action: 'same', targets: ['Young Adult'] }, user);

    expect(repository.saveTranslation).toHaveBeenCalledWith('Teen Fiction', 'same', ['Young Adult']);
    expect(tidy.applyDecision).toHaveBeenCalledWith([11, 12], 'teen fiction', ['Young Adult'], 1);
  });

  it('keeps a pick-per-book rule when a word is dropped from the waiting list', async () => {
    const { service, repository, tidy } = makeService();
    repository.findTranslationByWord.mockResolvedValue({ id: 2, word: 'Cottagecore', action: 'pick', targets: ['Fantasy', 'Romance'] });

    await service.decide('cottagecore', { action: 'drop' }, user);

    expect(repository.saveTranslation).not.toHaveBeenCalled();
    // The word comes off the books that still carry it.
    expect(tidy.applyDecision).toHaveBeenCalledWith([11, 12], 'cottagecore', [], 1);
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
    const { service, repository, tidy } = makeService();
    await expect(service.tidyPage(0, true, metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.waiting(metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.waitingBooks('cottagecore', metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.decide('cottagecore', { action: 'tag' }, metadataAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.addWord).not.toHaveBeenCalled();
    expect(tidy.applyDecision).not.toHaveBeenCalled();
    expect(tidy.tidyPage).not.toHaveBeenCalled();
  });

  it('refuses a decision that would file a word already on the other list', async () => {
    const { service, repository, tidy } = makeService();
    repository.waitingWord.mockResolvedValue('Witches');
    await expect(service.decide('witches', { action: 'genre' }, user)).rejects.toBeInstanceOf(ConflictException);
    expect(tidy.applyDecision).not.toHaveBeenCalled();
    expect(repository.clearWaiting).not.toHaveBeenCalled();
  });

  it('refuses a drop for a word a list already holds, since the list would win', async () => {
    const { service, repository, tidy } = makeService();
    repository.waitingWord.mockResolvedValue('Witches');
    await expect(service.decide('witches', { action: 'drop' }, user)).rejects.toBeInstanceOf(ConflictException);
    expect(repository.saveTranslation).not.toHaveBeenCalled();
    expect(tidy.applyDecision).not.toHaveBeenCalled();
  });
});
