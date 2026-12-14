/** A word as the lists compare it: lower case, single spaces. */
export function taxonomyKey(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ');
}

export type TranslationAction = 'same' | 'pick' | 'drop';

export interface TaxonomySnapshot {
  genres: ReadonlyMap<string, string>;
  tags: ReadonlyMap<string, string>;
  ageGroups: ReadonlyMap<string, number>;
  translations: ReadonlyMap<string, { action: TranslationAction; targets: readonly string[] }>;
}

export interface WaitingWord {
  word: string;
  /** For a 'pick' word the book gave no clue for, the list words it could become. */
  choices: string[] | null;
}

export interface TaxonomyResolution {
  genres: string[];
  tags: string[];
  /** Set only when the words point to exactly one age group. */
  ageGroupId: number | null;
  waiting: WaitingWord[];
}

/**
 * Words that point a 'pick' word towards one of its choices when the book does not carry the choice
 * itself, such as Dragons for Fantasy. Keys and clues are in `taxonomyKey` form.
 */
const PICK_CLUES: Readonly<Record<string, readonly string[]>> = {
  fantasy: [
    'magic',
    'dragons',
    'fae',
    'witches',
    'epic fantasy',
    'mythical creatures',
    'fairy tales',
    'mythology',
    'retellings',
    'mermaids',
    'medieval',
  ],
  'science fiction': [
    'space',
    'space opera',
    'aliens',
    'robots',
    'artificial intelligence',
    'time travel',
    'cyberpunk',
    'first contact',
    'post-apocalyptic',
    'dystopian',
    'technothrillers',
    'steampunk',
  ],
  mystery: ['amateur sleuths', 'cozy', 'true crime'],
  thriller: ['espionage', 'assassins', 'technothrillers', 'psychological'],
  romance: [
    'enemies to lovers',
    'friends to lovers',
    'slow burn',
    'fake dating',
    'second chance',
    'grumpy sunshine',
    'fated mates',
    'forced proximity',
    'love triangle',
  ],
  relationships: ['non-fiction', 'self-help', 'memoir', 'psychology'],
  horror: ['ghosts', 'zombies', 'occult', 'lovecraftian', 'demons', 'gothic'],
};

/**
 * Fork. Sorts a book's incoming genre and tag words into approved genres, approved tags and an
 * age group, following the translations. Words nothing covers come back as `waiting`, for an
 * admin to decide once; they are not written to the book.
 */
export function resolveTaxonomy(words: readonly string[], lists: TaxonomySnapshot): TaxonomyResolution {
  const genres = new Map<string, string>();
  const tags = new Map<string, string>();
  const ageGroupIds = new Set<number>();
  const waiting = new Map<string, WaitingWord>();
  const picks: { word: string; targets: readonly string[] }[] = [];
  const seen = new Set<string>();

  function place(name: string): void {
    const key = taxonomyKey(name);
    const ageGroupId = lists.ageGroups.get(key);
    if (ageGroupId !== undefined) ageGroupIds.add(ageGroupId);
    else if (lists.genres.has(key)) genres.set(key, lists.genres.get(key)!);
    else if (lists.tags.has(key)) tags.set(key, lists.tags.get(key)!);
  }

  for (const word of words) {
    const key = taxonomyKey(word);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (lists.ageGroups.has(key) || lists.genres.has(key) || lists.tags.has(key)) {
      place(word);
      continue;
    }
    const translation = lists.translations.get(key);
    if (!translation) {
      waiting.set(key, { word: word.trim(), choices: null });
    } else if (translation.action === 'same') {
      translation.targets.forEach(place);
    } else if (translation.action === 'pick') {
      picks.push({ word: word.trim(), targets: translation.targets });
    }
  }

  if (picks.length > 0) {
    const present = new Set([...seen, ...genres.keys(), ...tags.keys()]);
    for (const pick of picks) {
      const chosen = pick.targets.filter((target) => {
        const key = taxonomyKey(target);
        return present.has(key) || (PICK_CLUES[key] ?? []).some((clue) => present.has(clue));
      });
      if (chosen.length > 0) chosen.forEach(place);
      else waiting.set(taxonomyKey(pick.word), { word: pick.word, choices: [...pick.targets] });
    }
  }

  return {
    genres: [...genres.values()],
    tags: [...tags.values()],
    ageGroupId: ageGroupIds.size === 1 ? [...ageGroupIds][0]! : null,
    waiting: [...waiting.values()],
  };
}
