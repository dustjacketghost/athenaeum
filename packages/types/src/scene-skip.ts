/** Fork: finding sex scenes in a book's EPUB so the app can skip them in the audiobook. */
import type { BookSelectionPayload } from "./book-selection";

export const SCENE_SKIP_FEATURE = "scene-skip";

export type SceneSkipState = "none" | "running" | "ready" | "failed";

/** What finished scans of a book's text found, as its card carries it. */
export type SceneSkipResult = "found" | "none";

/** One scene, as a range of the EPUB's text. */
export interface SkipScene {
  /** The EPUB section (spine item) the scene starts in, as story guides count them. */
  section: number;
  /** Character offsets in that section's raw text. */
  start: number;
  /** The section the scene ends in, and the offset just past its last sentence there. */
  endSection: number;
  end: number;
  /** How far through the book's story text the scene starts and ends, from 0 to 1. */
  from: number;
  to: number;
  /** The scene's first and last sentences as the book has them, for finding it in the audio. */
  first: string;
  last: string;
}

/** A section's length, so the app can check its own copy of the EPUB lines up. */
export interface SceneSkipSection {
  section: number;
  chars: number;
  title: string | null;
}

export interface SceneSkipStatus {
  state: SceneSkipState;
  /** The EPUB the scenes are in; null when the book has none. */
  fileId: number | null;
  scenes: SkipScene[];
  sections: SceneSkipSection[];
  /** Passages read so far, and in all, while a scan runs. */
  done: number;
  total: number;
  error: string | null;
  scannedAt: string | null;
  /** Whether the caller may start a scan of this book on its own: they have the permission and the book meets the scan rule. */
  canScan: boolean;
  /** Whether the book meets the scan rule. A person can still scan a book that does not from the website. */
  matchesRule: boolean;
  /** What the kept scan cost in dollars, and on which model; only for people who manage app settings. */
  cost: number | null;
  model: string | null;
}

export interface SceneSkipScanRequest {
  /** The EPUB to scan; the book's first one when left out. */
  fileId?: number;
  /** Scan again even when a finished scan is kept. */
  again?: boolean;
  /** Scan even when the book does not meet the scan rule. */
  anyway?: boolean;
}

/** Fork: which books scene skip may scan on its own, kept in app settings under this key. */
export const SCENE_SKIP_RULE_KEY = "scene_skip_rule";

/** Genre and tag words a book needs one of, matched anywhere in the name, ignoring case. */
export const DEFAULT_SCENE_SKIP_WORDS: readonly string[] = [
  "Romance",
  "Romantasy",
  "Romantic",
  "Erotic",
  "Smut",
  "Spicy",
  "Steamy",
  "Reverse Harem",
  "Why Choose",
  "Omegaverse",
  "BDSM",
];

/** Age groups that qualify when no rule is saved yet, by name, ignoring case. */
export const DEFAULT_SCENE_SKIP_AGE_GROUPS: readonly string[] = ["Young Adult", "New Adult", "Adult"];

/**
 * Which books the app may have scanned. Books marked explicit always qualify. With `limited` off,
 * every book does. A person can still scan any book themselves from the website.
 */
export interface SceneSkipRule {
  limited: boolean;
  /** The book's age group must be one of these. */
  ageGroupIds: number[];
  /** Books with no age group qualify too. */
  includeNoAgeGroup: boolean;
  /** A genre or tag of the book must contain one of these. Empty lets any genre through. */
  words: string[];
}

export type SceneSkipRuleRequest = SceneSkipRule;

/** What a scan of a book would cost, worked out before it runs. */
export interface SceneSkipEstimate {
  fileId: number | null;
  /** Passages the model would read, one request each. */
  passages: number;
  words: number;
  /** Dollars; null when the model has no prices and has no finished scans to go by. */
  cost: number | null;
  model: string | null;
  /** `history` averages earlier scans on the same model; `prices` works from the model's prices. */
  basis: "history" | "prices" | null;
  /** Earlier scans the history average comes from. */
  scans: number;
  /** Whether the book meets the scan rule, so the app would scan it on its own. */
  matchesRule: boolean;
}

export const SCENE_SKIP_LIST_SORTS = ["scanned", "title", "cost", "scenes"] as const;
export type SceneSkipListSort = (typeof SCENE_SKIP_LIST_SORTS)[number];
export const SCENE_SKIP_LIST_MAX_LIMIT = 100;

export interface SceneSkipListItem {
  /** The scan's text key. */
  key: string;
  /** The book and file scanned; the lowest file id when copies share the text. Null when no file has it any more. */
  bookId: number | null;
  fileId: number | null;
  title: string | null;
  state: SceneSkipState;
  scenes: number;
  /** Passages read, and in all. */
  done: number;
  total: number;
  model: string | null;
  /** Dollars; null when the model had no prices. */
  cost: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  startedBy: string | null;
}

export interface SceneSkipList {
  items: SceneSkipListItem[];
  total: number;
}

export interface SceneSkipModelSummary {
  model: string;
  scans: number;
  /** Dollars over the scans with a known cost; null when none had one. */
  averageCost: number | null;
}

/** `GET admin/ai/features/scene-skip/summary`: every scan so far. */
export interface SceneSkipSummary {
  scans: number;
  ready: number;
  failed: number;
  running: number;
  /** Books found to have scenes. */
  withScenes: number;
  /** Dollars spent on every scan, failed ones too, where known. */
  cost: number;
  /** The middle cost of a finished scan; null when none had a known cost. */
  medianCost: number | null;
  /** Most scans first. */
  models: SceneSkipModelSummary[];
}

/** `POST scene-skip/bulk/estimate` and `POST scene-skip/bulk`: scan the selected books, a few at a time. */
export type SceneSkipBulkRequest = BookSelectionPayload & {
  /** Leave out books that do not meet the scan rule. */
  onlyMatching: boolean;
};

/** What scanning a selection would do and cost, worked out without reading the books. */
export interface SceneSkipBulkEstimate {
  /** Books selected. */
  books: number;
  /** Books that would be scanned. */
  toScan: number;
  /** Left out: already scanned, already waiting or scanning, no EPUB, or not meeting the rule. */
  scanned: number;
  waiting: number;
  noEpub: number;
  notMatching: number;
  /** Dollars for the books to scan; null when the model has no prices and no finished scans to go by. */
  cost: number | null;
  model: string | null;
  basis: "history" | "prices" | null;
  /** Books to scan whose length was guessed, since nothing has read them yet. */
  guessed: number;
}

export interface SceneSkipBulkResult {
  queued: number;
  /** Books waiting in the queue now, these included. */
  waiting: number;
}

/** `GET admin/ai/features/scene-skip/queue`: books waiting for a scan someone asked for. */
export interface SceneSkipQueueStatus {
  waiting: number;
  /** Why the queue stopped, such as the AI allowance running out; null while it runs. */
  paused: string | null;
}
