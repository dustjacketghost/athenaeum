import type { BookCard } from '@bookorbit/types';

import type { BookRepository } from './book.repository';

/**
 * Marks the cards of books that have a built story guide, and (fork) those marked explicit and
 * each book's age group, in one query each for the page. A series stack stands for several books, so it carries no mark. Each mark
 * is `true` or absent, never `false`.
 */
export async function attachCardGuides(
  repo: Pick<BookRepository, 'findBookIdsWithStoryGuide' | 'findExplicitBookIds' | 'findAgeGroupIds'>,
  cards: BookCard[],
): Promise<void> {
  const single = cards.filter((card) => (card.collapsedSeries?.bookCount ?? 1) <= 1);
  const bookIds = single.map((card) => card.id);
  const [guided, explicit, ageGroups] = await Promise.all([
    repo.findBookIdsWithStoryGuide(bookIds),
    repo.findExplicitBookIds(bookIds),
    repo.findAgeGroupIds(bookIds),
  ]);
  for (const card of single) {
    if (guided.has(card.id)) card.hasStoryGuide = true;
    if (explicit.has(card.id)) card.explicit = true;
    const ageGroupId = ageGroups.get(card.id);
    if (ageGroupId !== undefined) card.ageGroupId = ageGroupId;
  }
}
