import { describe, expect, it, vi } from 'vitest';

import type { BookCard, SceneSkipResult } from '@bookorbit/types';

import { attachCardGuides } from './book-card-guides';

const card = (id: number, extra: Partial<BookCard> = {}): BookCard => ({ id, ...extra }) as BookCard;
const repo = (ids: number[], explicitIds: number[] = [], ageGroups: [number, number][] = [], sceneSkips: [number, SceneSkipResult][] = []) => ({
  findBookIdsWithStoryGuide: vi.fn((asked: number[]) => Promise.resolve(new Set(asked.filter((id) => ids.includes(id))))),
  findExplicitBookIds: vi.fn((asked: number[]) => Promise.resolve(new Set(asked.filter((id) => explicitIds.includes(id))))),
  findAgeGroupIds: vi.fn((asked: number[]) => Promise.resolve(new Map(ageGroups.filter(([id]) => asked.includes(id))))),
  findSceneSkipResults: vi.fn((asked: number[]) => Promise.resolve(new Map(sceneSkips.filter(([id]) => asked.includes(id))))),
});

describe('attachCardGuides', () => {
  it('marks the cards of books that have a guide, and leaves the others without the field', async () => {
    const cards = [card(1), card(2), card(3)];
    await attachCardGuides(repo([1, 3]), cards);
    expect(cards.map((c) => c.hasStoryGuide)).toEqual([true, undefined, true]);
    expect(cards[1]).not.toHaveProperty('hasStoryGuide');
  });

  it('asks once for the page, and not about a stack of several books', async () => {
    const source = repo([1, 2]);
    const cards = [card(1), card(2, { collapsedSeries: { bookCount: 4 } as BookCard['collapsedSeries'] })];
    await attachCardGuides(source, cards);
    expect(source.findBookIdsWithStoryGuide).toHaveBeenCalledExactlyOnceWith([1]);
    expect(cards[1]).not.toHaveProperty('hasStoryGuide');
  });

  it('changes nothing for a page with no guides', async () => {
    const cards = [card(1)];
    await attachCardGuides(repo([]), cards);
    expect(cards).toEqual([card(1)]);
  });

  it('marks the cards of books marked explicit, but not a stack of several books', async () => {
    const cards = [card(1), card(2), card(3, { collapsedSeries: { bookCount: 2 } as BookCard['collapsedSeries'] })];
    await attachCardGuides(repo([], [2, 3]), cards);
    expect(cards.map((c) => c.explicit)).toEqual([undefined, true, undefined]);
    expect(cards[0]).not.toHaveProperty('explicit');
  });

  it('gives each card its age group, but not a stack of several books', async () => {
    const cards = [card(1), card(2), card(3, { collapsedSeries: { bookCount: 2 } as BookCard['collapsedSeries'] })];
    await attachCardGuides(
      repo(
        [],
        [],
        [
          [2, 5],
          [3, 6],
        ],
      ),
      cards,
    );
    expect(cards.map((c) => c.ageGroupId)).toEqual([undefined, 5, undefined]);
    expect(cards[0]).not.toHaveProperty('ageGroupId');
  });

  it('says what the scan of each book found, but not for an unscanned book or a stack of several books', async () => {
    const cards = [card(1), card(2), card(3), card(4, { collapsedSeries: { bookCount: 2 } as BookCard['collapsedSeries'] })];
    const scans: [number, SceneSkipResult][] = [
      [2, 'found'],
      [3, 'none'],
      [4, 'found'],
    ];
    await attachCardGuides(repo([], [], [], scans), cards);
    expect(cards.map((c) => c.sceneSkip)).toEqual([undefined, 'found', 'none', undefined]);
    expect(cards[0]).not.toHaveProperty('sceneSkip');
  });
});
