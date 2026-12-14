import { describe, expect, it } from 'vitest';

import { resolveTaxonomy, taxonomyKey, type TaxonomySnapshot } from './taxonomy-resolver';

function snapshot(): TaxonomySnapshot {
  const map = (names: string[]) => new Map(names.map((name) => [taxonomyKey(name), name]));
  return {
    genres: map(['Fantasy', 'Science Fiction', 'Mystery', 'Thriller', 'Romance', 'Non-Fiction']),
    tags: map(['Witches', 'Magic', 'Space', 'Cozy', 'Relationships', 'Dark', 'Humor']),
    ageGroups: new Map([
      ['middle grade', 1],
      ['young adult', 2],
    ]),
    translations: new Map([
      ['suspense', { action: 'same' as const, targets: ['Thriller'] }],
      ['romantic comedy', { action: 'same' as const, targets: ['Romance', 'Humor'] }],
      ['juvenile fiction', { action: 'same' as const, targets: ['Middle Grade'] }],
      ['fiction', { action: 'drop' as const, targets: [] }],
      ['science fiction & fantasy', { action: 'pick' as const, targets: ['Science Fiction', 'Fantasy'] }],
      ['love', { action: 'pick' as const, targets: ['Romance', 'Relationships'] }],
    ]),
  };
}

describe('resolveTaxonomy', () => {
  it('puts list words in their own field whichever field they came in, in the list spelling', () => {
    const result = resolveTaxonomy(['fantasy', ' Witches ', 'MYSTERY', 'Fantasy'], snapshot());
    expect(result).toEqual({ genres: ['Fantasy', 'Mystery'], tags: ['Witches'], ageGroupId: null, waiting: [] });
  });

  it('follows translations: swaps, splits, drops and age groups', () => {
    const result = resolveTaxonomy(['Suspense', 'Romantic Comedy', 'Fiction', 'Juvenile Fiction'], snapshot());
    expect(result.genres).toEqual(['Thriller', 'Romance']);
    expect(result.tags).toEqual(['Humor']);
    expect(result.ageGroupId).toBe(1);
    expect(result.waiting).toEqual([]);
  });

  it('picks per book from the other words, or holds the word with its choices', () => {
    const clued = resolveTaxonomy(['Science Fiction & Fantasy', 'Magic'], snapshot());
    expect(clued.genres).toEqual(['Fantasy']);
    expect(clued.tags).toEqual(['Magic']);

    const present = resolveTaxonomy(['Love', 'Romance'], snapshot());
    expect(present.genres).toEqual(['Romance']);
    expect(present.waiting).toEqual([]);

    const unclear = resolveTaxonomy(['Science Fiction & Fantasy'], snapshot());
    expect(unclear.genres).toEqual([]);
    expect(unclear.waiting).toEqual([{ word: 'Science Fiction & Fantasy', choices: ['Science Fiction', 'Fantasy'] }]);
  });

  it('holds words nothing covers, and sets no age group when two are named', () => {
    const result = resolveTaxonomy(['Middle Grade', 'Young Adult', 'Cottagecore', 'Witches'], snapshot());
    expect(result.ageGroupId).toBeNull();
    expect(result.tags).toEqual(['Witches']);
    expect(result.waiting).toEqual([{ word: 'Cottagecore', choices: null }]);
  });

  it('ignores blank words and translation targets that left the lists', () => {
    const lists = snapshot();
    (lists.translations as Map<string, { action: 'same'; targets: string[] }>).set('gone', { action: 'same', targets: ['Removed Word'] });
    expect(resolveTaxonomy(['  ', 'Gone'], lists)).toEqual({ genres: [], tags: [], ageGroupId: null, waiting: [] });
  });
});
