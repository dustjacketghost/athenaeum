import type { AiJobKind, AiJobStatus } from "./ai-jobs";

/** Fork: which of a slot's models a ledger row went to. `earlier` is one the slot no longer lists. */
export type StoryGuideReportRole = "main" | "backup-1" | "backup-2" | "earlier";

/** Fork: what one model did for a story guide, over every run that paid for it. */
export interface StoryGuideReportModel {
  /** The slot the request was made for, such as `fast` or `careful`. */
  slot: string;
  model: string;
  role: StoryGuideReportRole;
  tries: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  /** Dollars; null when none of its tries had a price. */
  cost: number | null;
}

/** Fork: one job that worked on the guide. A Try again reuses the work earlier runs paid for. */
export interface StoryGuideReportRun {
  kind: AiJobKind;
  status: AiJobStatus;
  startedAt: string | null;
  finishedAt: string | null;
  /** Dollars; null when nothing it sent had a price. */
  cost: number | null;
}

/** Fork: the models and costs behind a book's story guide. */
export interface StoryGuideBuildReport {
  builtAt: string;
  runs: StoryGuideReportRun[];
  /** Slot by slot, main model first. */
  models: StoryGuideReportModel[];
  tries: number;
  failed: number;
  /** Dollars over every model; null when no model had a price. */
  cost: number | null;
}

/**
 * Fork: `GET books/:bookId/story-guide/build-report`. `report` is null when the book has no guide
 * built here: none at all, or one that came from a file.
 */
export interface StoryGuideBuildReportResponse {
  report: StoryGuideBuildReport | null;
}
