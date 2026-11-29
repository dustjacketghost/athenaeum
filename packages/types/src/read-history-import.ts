import type { ReadStatus } from "./book";

export type ReadHistoryImportSource = "storygraph" | "audiobookshelf";

export type ReadHistoryImportedStatus = "read" | "reading" | "abandoned" | "on_hold" | "want_to_read";

export type ReadHistoryImportMatchMethod = "isbn" | "asin" | "title_author";

/**
 * will_update: something on this row will be imported. needs_review: the same, but matched on title and
 * author only, so it is imported only when selected. up_to_date: BookOrbit already holds everything this
 * row carries. unmatched / skipped: nothing is imported.
 */
export type ReadHistoryImportOutcome = "will_update" | "needs_review" | "up_to_date" | "unmatched" | "skipped";

export interface ReadHistoryImportRead {
  startedOn: string | null;
  finishedOn: string | null;
}

export interface ReadHistoryImportRow {
  key: string;
  sourceTitle: string | null;
  sourceAuthors: string[];
  sourceStatusLabel: string;
  importedStatus: ReadHistoryImportedStatus | null;
  startedOn: string | null;
  finishedOn: string | null;
  reads: ReadHistoryImportRead[];
  progressPercent: number | null;
  /** The source's own rating, before rounding (StoryGraph allows quarter stars). */
  sourceRating: number | null;
  /** The rating BookOrbit will store, in eighth-star steps (quarter stars come over exactly). */
  rating: number | null;
  localBookId: number | null;
  localTitle: string | null;
  localAuthors: string[];
  localStatus: ReadStatus | null;
  matchMethod: ReadHistoryImportMatchMethod | null;
  outcome: ReadHistoryImportOutcome;
  reason: string;
  setsStatus: boolean;
  setsProgress: boolean;
  setsRating: boolean;
}

export interface ReadHistoryImportSummary {
  total: number;
  willUpdate: number;
  needsReview: number;
  upToDate: number;
  unmatched: number;
  skipped: number;
  statuses: number;
  progress: number;
  ratings: number;
}

export interface ReadHistoryImportPreview {
  source: ReadHistoryImportSource;
  summary: ReadHistoryImportSummary;
  rows: ReadHistoryImportRow[];
}

export interface ReadHistoryImportResult {
  source: ReadHistoryImportSource;
  applied: number;
  statusesApplied: number;
  progressApplied: number;
  ratingsApplied: number;
  failed: number;
}

export interface StorygraphHistoryImportPayload {
  csv: string;
  /** Rows to import. Without it, every will_update row is imported. */
  selectedKeys?: string[];
}

export interface AudiobookshelfHistoryImportPayload {
  serverUrl: string;
  apiKey: string;
  selectedKeys?: string[];
}

/** StoryGraph exports run a few hundred bytes a book, so this allows libraries far beyond any real one. */
export const STORYGRAPH_IMPORT_MAX_CSV_BYTES = 20 * 1024 * 1024;
