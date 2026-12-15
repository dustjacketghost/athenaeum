import { describe, expect, it, vi } from 'vitest';

import { taxonomyKey, type TaxonomySnapshot } from './taxonomy-resolver';
import { planDecision, planTidy } from './taxonomy-tidy';
import { TaxonomyTidyService } from './taxonomy-tidy.service';

function snapshot(): TaxonomySnapshot {
  const map = (names: string[]) => new Map(names.map((name) => [taxonomyKey(name), name]));
  return {
    genres: map(['Fantasy', 'Romance', 'Paranormal']),
    tags: map(['Witches', 'Magic']),
    ageGroups: new Map([['young adult', 2]]),
    translations: new Map([
      ['paranormal romance', { action: 'same' as const, targets: ['Paranormal', 'Romance'] }],
      ['fiction', { action: 'drop' as const, targets: [] }],
    ]),
  };
}

describe('planTidy', () => {
  it('moves list words to their field, follows translations and fills the age group', () => {
    const plan = planTidy({ genres: ['Witches', 'Young Adult', 'Fiction'], tags: ['fantasy', 'Paranormal Romance'] }, snapshot());
    expect(plan.genres).toEqual(['Fantasy', 'Paranormal', 'Romance']);
    expect(plan.tags).toEqual(['Witches']);
    expect(plan.ageGroupId).toBe(2);
    expect(plan.genresChanged).toBe(true);
    expect(plan.tagsChanged).toBe(true);
  });

  it('keeps unknown words where they are and reports them as waiting', () => {
    const plan = planTidy({ genres: ['Fantasy', 'Cottagecore'], tags: ['Magic', 'Slow Burn'] }, snapshot());
    expect(plan.genres).toEqual(['Fantasy', 'Cottagecore']);
    expect(plan.tags).toEqual(['Magic', 'Slow Burn']);
    expect(plan.genresChanged).toBe(false);
    expect(plan.tagsChanged).toBe(false);
    expect(plan.waiting.map((entry) => entry.word)).toEqual(['Cottagecore', 'Slow Burn']);
  });

  it('leaves a genre that a content restriction uses', () => {
    const plan = planTidy({ genres: ['Fiction', 'Fantasy'], tags: [] }, snapshot(), { genres: new Set(['fiction']), tags: new Set() });
    expect(plan.genres).toEqual(['Fiction', 'Fantasy']);
    expect(plan.genresChanged).toBe(false);
  });

  it('leaves a tag that a content restriction uses', () => {
    const plan = planTidy({ genres: ['Fantasy'], tags: ['Fiction', 'Witches'] }, snapshot(), { genres: new Set(), tags: new Set(['fiction']) });
    expect(plan.tags).toEqual(['Fiction', 'Witches']);
    expect(plan.tagsChanged).toBe(false);
  });

  it('sees no change in an already tidy book, whatever the order', () => {
    const plan = planTidy({ genres: ['Romance', 'Fantasy'], tags: ['Witches'] }, snapshot());
    expect(plan.genresChanged).toBe(false);
    expect(plan.tagsChanged).toBe(false);
  });
});

describe('planDecision', () => {
  it('takes the word off both fields and adds the decision', () => {
    const plan = planDecision({ genres: ['Cottagecore', 'Fantasy'], tags: ['cottagecore'] }, 'cottagecore', { genres: [], tags: ['Cottagecore'] });
    expect(plan.genres).toEqual(['Fantasy']);
    expect(plan.tags).toEqual(['Cottagecore']);
    expect(plan.genresChanged).toBe(true);
    expect(plan.tagsChanged).toBe(true);
  });

  it('keeps the word where a content restriction uses it', () => {
    const plan = planDecision(
      { genres: ['Cottagecore'], tags: [] },
      'cottagecore',
      { genres: [], tags: ['Cottagecore'] },
      {
        genres: new Set(['cottagecore']),
        tags: new Set(),
      },
    );
    expect(plan.genres).toEqual(['Cottagecore']);
    expect(plan.genresChanged).toBe(false);
  });
});

describe('TaxonomyTidyService', () => {
  const tx = { tx: true };

  function makeService(locked: string[] = []) {
    const repository = {
      countBooks: vi.fn().mockResolvedValue(3),
      bookIdsAfter: vi.fn().mockResolvedValue([1, 2, 3]),
      bookWords: vi.fn().mockResolvedValue(
        new Map([
          [1, { genres: ['Witches', 'Young Adult'], tags: [] }],
          [2, { genres: ['Fantasy'], tags: ['Cottagecore'] }],
        ]),
      ),
      recordWaiting: vi.fn().mockResolvedValue(undefined),
      touchBooks: vi.fn().mockResolvedValue(undefined),
      restrictedTagNames: vi.fn().mockResolvedValue(new Set()),
      transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(tx)),
    };
    const lists = { isEnabled: vi.fn().mockResolvedValue(true), snapshot: vi.fn().mockResolvedValue(snapshot()) };
    const ageGroups = {
      restrictedGenreNames: vi.fn().mockResolvedValue(new Set()),
      currentFor: vi.fn().mockResolvedValue(new Map()),
      assignIfUnset: vi.fn().mockResolvedValue([1]),
    };
    const locks = { getLockedFieldsMap: vi.fn().mockResolvedValue(new Map([[1, locked]])) };
    const metadata = { replaceGenres: vi.fn().mockResolvedValue(undefined), replaceTags: vi.fn().mockResolvedValue(undefined) };
    const scores = { calculateAndSaveMany: vi.fn().mockResolvedValue(undefined) };
    const fileWrites = { scheduleWrite: vi.fn() };
    const fileRenames = { scheduleRename: vi.fn() };
    const events = { emit: vi.fn() };
    const service = new TaxonomyTidyService(
      repository as never,
      lists as never,
      ageGroups as never,
      locks as never,
      metadata as never,
      scores as never,
      fileWrites as never,
      fileRenames as never,
      events as never,
    );
    return { service, repository, lists, ageGroups, metadata, scores, fileWrites, events };
  }

  it('only counts on a check', async () => {
    const { service, metadata, repository, ageGroups } = makeService();
    const page = await service.tidyPage(0, false, 1);
    expect(page).toMatchObject({ totalBooks: 3, scanned: 3, lastId: 3, done: true, booksChanged: 1, ageGroupsFilled: 1, booksLocked: 0 });
    expect(page.waitingWords).toEqual(['Cottagecore']);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(repository.recordWaiting).not.toHaveBeenCalled();
    expect(ageGroups.assignIfUnset).not.toHaveBeenCalled();
  });

  it('saves each book in one go, records waiting words and fills the age group', async () => {
    const { service, metadata, repository, ageGroups, scores, fileWrites, events } = makeService();
    await service.tidyPage(0, true, 1);
    expect(metadata.replaceGenres).toHaveBeenCalledWith(1, [], { skipGenrePolicy: true, executor: tx });
    expect(metadata.replaceTags).toHaveBeenCalledWith(1, ['Witches'], { executor: tx });
    expect(repository.recordWaiting).toHaveBeenCalledWith(2, [{ word: 'Cottagecore', choices: null }], tx);
    expect(repository.touchBooks).toHaveBeenCalledWith([1], tx);
    expect(ageGroups.assignIfUnset).toHaveBeenCalledWith([1], 2, tx);
    expect(scores.calculateAndSaveMany).toHaveBeenCalledWith([1]);
    expect(fileWrites.scheduleWrite).toHaveBeenCalledWith(1, 'auto', 1);
    expect(events.emit).toHaveBeenCalledWith('book.metadata-changed', { userId: 1, bookIds: [1] });
  });

  it('leaves a book alone when a field it would change is locked', async () => {
    const { service, metadata } = makeService(['genres']);
    const page = await service.tidyPage(0, true, 1);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(metadata.replaceTags).not.toHaveBeenCalled();
    expect(page.booksLocked).toBe(1);
    expect(page.booksChanged).toBe(0);
  });

  it('still queues the unknown words of a locked book', async () => {
    const { service, repository, metadata } = makeService(['genres']);
    repository.bookWords.mockResolvedValue(new Map([[1, { genres: ['Witches', 'Cottagecore'], tags: [] }]]));
    await service.tidyPage(0, true, 1);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(repository.recordWaiting).toHaveBeenCalledWith(1, [{ word: 'Cottagecore', choices: null }]);
  });

  it('still runs the follow-ups for books saved before a later one failed', async () => {
    const { service, repository, scores, events } = makeService();
    repository.transaction
      .mockImplementationOnce(async (work: (tx: unknown) => Promise<unknown>) => work(tx))
      .mockRejectedValueOnce(new Error('database went away'));
    await expect(service.tidyPage(0, true, 1)).rejects.toThrow('database went away');
    expect(scores.calculateAndSaveMany).toHaveBeenCalledWith([1]);
    expect(events.emit).toHaveBeenCalledWith('book.metadata-changed', { userId: 1, bookIds: [1] });
  });

  it('refuses while the lists are off', async () => {
    const { service, lists } = makeService();
    lists.isEnabled.mockResolvedValue(false);
    await expect(service.tidyPage(0, false, 1)).rejects.toThrow('Switch the genre and tag lists on first');
  });

  it('applies a decision to the waiting books', async () => {
    const { service, metadata, repository } = makeService();
    const outcome = await service.applyDecision([2], 'cottagecore', ['Witches'], 1);
    expect(metadata.replaceTags).toHaveBeenCalledWith(2, ['Witches'], { executor: tx });
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(repository.touchBooks).toHaveBeenCalledWith([2], tx);
    expect(outcome).toEqual({ changed: 1, blocked: [] });
  });

  it('keeps a book waiting when a lock holds the decision back', async () => {
    const { service, metadata, repository } = makeService(['tags']);
    repository.bookWords.mockResolvedValue(new Map([[1, { genres: ['Cottagecore'], tags: [] }]]));
    const outcome = await service.applyDecision([1], 'cottagecore', ['Witches'], 1);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(outcome).toEqual({ changed: 0, blocked: [1] });
  });

  it('leaves the age group alone when a decision names two', async () => {
    const { service, ageGroups, lists } = makeService();
    const lists2 = snapshot();
    lists2.ageGroups.set('adult', 4);
    lists.snapshot.mockResolvedValue(lists2);
    await service.applyDecision([2], 'cottagecore', ['Young Adult', 'Adult'], 1);
    expect(ageGroups.assignIfUnset).not.toHaveBeenCalled();
  });
});
