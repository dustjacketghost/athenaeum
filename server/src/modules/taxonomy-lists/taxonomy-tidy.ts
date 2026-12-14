import { resolveTaxonomy, taxonomyKey, type TaxonomySnapshot, type WaitingWord } from './taxonomy-resolver';

export interface BookWords {
  genres: string[];
  tags: string[];
}

export interface TidyPlan extends BookWords {
  genresChanged: boolean;
  tagsChanged: boolean;
  /** Set only when the words point to exactly one age group. */
  ageGroupId: number | null;
  /** Words the lists do not cover. They stay on the book, in the field they were in. */
  waiting: WaitingWord[];
}

/**
 * Fork. Runs a book's current genres and tags through the lists. Unlike incoming metadata, words
 * the lists do not cover stay where they are until someone decides them, and genres a person's
 * content restrictions use are left alone so the restriction keeps working.
 */
export function planTidy(current: BookWords, lists: TaxonomySnapshot, restrictedGenres: ReadonlySet<string> = new Set()): TidyPlan {
  const keptGenres = current.genres.filter((name) => restrictedGenres.has(name.trim().toLowerCase()));
  const looseGenres = current.genres.filter((name) => !restrictedGenres.has(name.trim().toLowerCase()));
  const resolution = resolveTaxonomy([...looseGenres, ...current.tags], lists);
  const waitingKeys = new Set(resolution.waiting.map((entry) => taxonomyKey(entry.word)));
  const unknown = (names: readonly string[]) => names.filter((name) => waitingKeys.has(taxonomyKey(name)));

  const genres = uniqueByKey([...keptGenres, ...resolution.genres, ...unknown(looseGenres)]);
  const tags = uniqueByKey([...resolution.tags, ...unknown(current.tags)]);
  return {
    genres,
    tags,
    genresChanged: !sameNames(current.genres, genres),
    tagsChanged: !sameNames(current.tags, tags),
    ageGroupId: resolution.ageGroupId,
    waiting: resolution.waiting,
  };
}

/**
 * Fork. What a decided waiting word does to one book: the word comes off both fields and the
 * decision's genres and tags go on.
 */
export function planDecision(current: BookWords, wordKey: string, add: { genres: readonly string[]; tags: readonly string[] }): TidyPlan {
  const genres = uniqueByKey([...current.genres.filter((name) => taxonomyKey(name) !== wordKey), ...add.genres]);
  const tags = uniqueByKey([...current.tags.filter((name) => taxonomyKey(name) !== wordKey), ...add.tags]);
  return {
    genres,
    tags,
    genresChanged: !sameNames(current.genres, genres),
    tagsChanged: !sameNames(current.tags, tags),
    ageGroupId: null,
    waiting: [],
  };
}

function uniqueByKey(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = taxonomyKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out;
}

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((name, index) => name === right[index]);
}
