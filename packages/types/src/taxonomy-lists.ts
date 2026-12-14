/** Fork. Approved genre and tag lists, translations for other words, and words waiting for a decision. */
export type TaxonomyListKind = "genre" | "tag";
export type TaxonomyTranslationAction = "same" | "pick" | "drop";

export const TAXONOMY_LISTS_ENABLED_KEY = "taxonomy_lists_enabled";
export const MAX_TAXONOMY_WORD_LENGTH = 120;
export const MAX_TAXONOMY_TRANSLATION_WORD_LENGTH = 200;
export const MAX_TAXONOMY_TRANSLATION_TARGETS = 5;

export interface TaxonomyListWord {
  id: number;
  name: string;
  kind: TaxonomyListKind;
}

export interface TaxonomyTranslation {
  id: number;
  word: string;
  action: TaxonomyTranslationAction;
  /** List words or age group names. Empty for "drop". */
  targets: string[];
}

export interface TaxonomyListsOverview {
  enabled: boolean;
  words: TaxonomyListWord[];
  translations: TaxonomyTranslation[];
  /** Age group names, which translations may point at too. */
  ageGroups: string[];
}

export interface TaxonomyWaitingWord {
  wordKey: string;
  word: string;
  books: number;
  /** Set for a "pick" word whose books gave no clue: the words it could become. */
  choices: string[] | null;
}

export interface TaxonomyWaitingList {
  words: TaxonomyWaitingWord[];
  /** Distinct waiting words, including any past the page. */
  total: number;
}

export interface TaxonomyWaitingBook {
  bookId: number;
  title: string | null;
}

export type TaxonomyWaitingDecision =
  { action: "genre" | "tag" } | { action: "same"; targets: string[] } | { action: "drop" } | { action: "skip"; bookIds: number[] };

export interface TaxonomyDecisionResult {
  /** Books that got a genre, tag or age group from the decision. */
  booksUpdated: number;
  /** Books taken off the waiting list. */
  cleared: number;
}

/** One page of the "Tidy my library" pass, which runs every book's genres and tags through the lists. */
export interface TaxonomyTidyPage {
  /** Books in the library, for the progress bar. */
  totalBooks: number;
  /** Books looked at on this page. */
  scanned: number;
  /** The last book id on this page: send it back as `afterId` for the next one. */
  lastId: number;
  done: boolean;
  /** Books whose genres or tags change (or would, on a check). */
  booksChanged: number;
  /** Empty age groups filled from a genre or tag word. */
  ageGroupsFilled: number;
  /** Books with a locked genre or tag field that would have changed. */
  booksLocked: number;
  /** Words the lists do not cover. They stay on the books and wait for a decision. */
  waitingWords: string[];
}
