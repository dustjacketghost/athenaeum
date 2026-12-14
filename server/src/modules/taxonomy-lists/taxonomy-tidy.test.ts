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
    const plan = planTidy({ genres: ['Fiction', 'Fantasy'], tags: [] }, snapshot(), new Set(['fiction']));
    expect(plan.genres).toEqual(['Fiction', 'Fantasy']);
    expect(plan.genresChanged).toBe(false);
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
});

describe('TaxonomyTidyService', () => {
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
    };
    const lists = { isEnabled: vi.fn().mockResolvedValue(true), snapshot: vi.fn().mockResolvedValue(snapshot()) };
    const ageGroups = {
      restrictedGenreNames: vi.fn().mockResolvedValue(new Set()),
      currentFor: vi.fn().mockResolvedValue(new Map()),
      assignIfUnset: vi.fn().mockResolvedValue([1]),
    };
    const locks = { getLockedFieldsMap: vi.fn().mockResolvedValue(new Map([[1, locked]])) };
    const metadata = { replaceGenres: vi.fn().mockResolvedValue(undefined), replaceTags: vi.fn().mockResolvedValue(undefined) };
    const service = new TaxonomyTidyService(repository as never, lists as never, ageGroups as never, locks as never, metadata as never);
    return { service, repository, lists, ageGroups, metadata };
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

  it('saves the tidy, records waiting words and fills the age group', async () => {
    const { service, metadata, repository, ageGroups } = makeService();
    await service.tidyPage(0, true, 1);
    expect(metadata.replaceGenres).toHaveBeenCalledWith(1, [], { skipGenrePolicy: true });
    expect(metadata.replaceTags).toHaveBeenCalledWith(1, ['Witches']);
    expect(repository.recordWaiting).toHaveBeenCalledWith(2, [{ word: 'Cottagecore', choices: null }]);
    expect(ageGroups.assignIfUnset).toHaveBeenCalledWith([1], 2);
    expect(repository.touchBooks).toHaveBeenCalledWith([1]);
  });

  it('leaves a locked field alone and counts the book', async () => {
    const { service, metadata } = makeService(['genres']);
    const page = await service.tidyPage(0, true, 1);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(metadata.replaceTags).toHaveBeenCalledWith(1, ['Witches']);
    expect(page.booksLocked).toBe(1);
  });

  it('refuses while the lists are off', async () => {
    const { service, lists } = makeService();
    lists.isEnabled.mockResolvedValue(false);
    await expect(service.tidyPage(0, false, 1)).rejects.toThrow('Switch the genre and tag lists on first');
  });

  it('applies a decision to the waiting books', async () => {
    const { service, metadata, repository } = makeService();
    const changed = await service.applyDecision([2], 'cottagecore', ['Witches']);
    expect(metadata.replaceTags).toHaveBeenCalledWith(2, ['Witches']);
    expect(metadata.replaceGenres).not.toHaveBeenCalled();
    expect(repository.touchBooks).toHaveBeenCalledWith([2]);
    expect(changed).toBe(1);
  });
});
