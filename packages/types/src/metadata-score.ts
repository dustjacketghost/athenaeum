import { getBookMediaProfile, type BookFileRef } from "./book";

export type MetadataScoreField =
  | "title"
  | "subtitle"
  | "description"
  | "coverSource"
  | "genres"
  | "isbn13"
  | "publisher"
  | "publishedYear"
  | "language"
  | "isbn10"
  | "pageCount"
  | "rating"
  | "seriesName"
  | "seriesIndex"
  | "seriesTotal"
  | "tags"
  | "authors"
  | "googleBooksId"
  | "goodreadsId"
  | "amazonId"
  | "hardcoverId"
  | "openLibraryId"
  | "itunesId"
  | "koboId"
  | "aladinId"
  | "audiobookChapters"
  | "editionName"
  | "originalPublishedYear"
  | "ageGroup"
  | "narrators";

export type MetadataScoreGroup = "core" | "publishing" | "classification" | "enrichment" | "providers";

/**
 * How the scorer decides a field is present. The client shows this to explain a row; the server
 * keeps the matching behaviour in SCORE_RULES. The two must stay in step.
 */
export type MetadataScoreRule =
  | "text"
  | "positive"
  | "count"
  | "cover"
  | "providerId"
  | "seriesName"
  | "seriesIndex"
  | "seriesTotal"
  | "audiobookChapters"
  | "pageCount"
  | "narrators";

export interface MetadataScoreFieldMeta {
  group: MetadataScoreGroup;
  rule: MetadataScoreRule;
  defaultWeight: number;
}

export const METADATA_SCORE_FIELDS: Record<MetadataScoreField, MetadataScoreFieldMeta> = {
  title: { group: "core", rule: "text", defaultWeight: 10 },
  authors: { group: "core", rule: "count", defaultWeight: 10 },
  coverSource: { group: "core", rule: "cover", defaultWeight: 10 },
  description: { group: "core", rule: "text", defaultWeight: 8 },
  genres: { group: "core", rule: "count", defaultWeight: 6 },
  // Fork. Choosing "None" removes the age group, so a book set to None counts as missing it.
  ageGroup: { group: "core", rule: "text", defaultWeight: 5 },
  // Fork. Only scored for a book with an audiobook file, so an ebook alone is never marked down.
  narrators: { group: "core", rule: "narrators", defaultWeight: 5 },
  subtitle: { group: "core", rule: "text", defaultWeight: 0 },
  publisher: { group: "publishing", rule: "text", defaultWeight: 4 },
  publishedYear: { group: "publishing", rule: "positive", defaultWeight: 4 },
  language: { group: "publishing", rule: "text", defaultWeight: 4 },
  // Fork. Not scored for an audiobook with no ebook or comic file, since an audiobook has no pages.
  pageCount: { group: "publishing", rule: "pageCount", defaultWeight: 2 },
  // Fork. Off until given a weight, so turning them on is a choice and existing scores stay as they were.
  editionName: { group: "publishing", rule: "text", defaultWeight: 0 },
  originalPublishedYear: { group: "publishing", rule: "positive", defaultWeight: 0 },
  isbn13: { group: "classification", rule: "text", defaultWeight: 7 },
  isbn10: { group: "classification", rule: "text", defaultWeight: 2 },
  // Fork. The three series fields are only scored for a book in a series, so a standalone book is never marked down.
  seriesName: { group: "classification", rule: "seriesName", defaultWeight: 0 },
  seriesIndex: { group: "classification", rule: "seriesIndex", defaultWeight: 0 },
  // Fork. The "of" number: how many books the book's main series holds. Not scored for a magazine issue.
  seriesTotal: { group: "classification", rule: "seriesTotal", defaultWeight: 0 },
  tags: { group: "enrichment", rule: "count", defaultWeight: 2 },
  // Fork. Counts the ratings fetched from book sites (the "Community rating" label), not the file's own or a reader's.
  rating: { group: "enrichment", rule: "count", defaultWeight: 1 },
  // Fork. Off until given a weight. Only scored for a book with an M4B file, so an ebook alone is never marked down.
  audiobookChapters: { group: "enrichment", rule: "audiobookChapters", defaultWeight: 0 },
  googleBooksId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  goodreadsId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  amazonId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  hardcoverId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  openLibraryId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  itunesId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  koboId: { group: "providers", rule: "providerId", defaultWeight: 1 },
  aladinId: { group: "providers", rule: "providerId", defaultWeight: 1 },
};

/** Display order for the groups. Not alphabetical: it runs from most to least weight by default. */
export const METADATA_SCORE_GROUPS: readonly MetadataScoreGroup[] = ["core", "publishing", "classification", "enrichment", "providers"];

export type MetadataScoreWeights = Record<MetadataScoreField, number>;

/**
 * Fork. Audiobook chapters count only for a book with an M4B file; for any other book the field is left out of the
 * score, denominator included.
 */
export function audiobookChaptersApply(fileFormats: readonly (string | null | undefined)[]): boolean {
  return fileFormats.some((format) => format?.toLowerCase() === "m4b");
}

/**
 * Fork. Page count counts unless the book is audio only: an audio file and no ebook or comic file. For an audio-only
 * book the field is left out of the score, denominator included. Mirrors `audioOnly` in METADATA_SCORE_BASE_SELECT.
 */
export function pageCountApplies(files: readonly Pick<BookFileRef, "format" | "role">[]): boolean {
  const media = getBookMediaProfile(files);
  return !media.hasAudio || media.hasEbook || media.hasComic;
}

/**
 * Fork. Narrators count only for a book with an audiobook file; for any other book the field is left out of the
 * score, denominator included. Mirrors `hasAudio` in METADATA_SCORE_BASE_SELECT.
 */
export function narratorsApply(files: readonly Pick<BookFileRef, "format" | "role">[]): boolean {
  return getBookMediaProfile(files).hasAudio;
}

/**
 * Fork. Community rating counts unless every book site that lists the book has no ratings yet (a stored 0): then the
 * field is left out of the score, denominator included. A book with no site rating at all still counts as missing.
 * Mirrors the rating rule in MetadataScoreScorer.
 */
export function communityRatingApplies(ratings: readonly { rating: number }[]): boolean {
  return ratings.some((entry) => entry.rating > 0) || !ratings.some((entry) => entry.rating <= 0);
}

/**
 * Fork. Series name, index and total count only for a book in a series; for any other book they are left out of the
 * score, denominator included. Nothing marks a book as standalone, so a book with no series name counts as one.
 */
export function seriesFieldsApply(seriesName: string | null | undefined): boolean {
  return typeof seriesName === "string" && seriesName.trim().length > 0;
}

/** Fork. The series total also skips a magazine issue, since a magazine has no set number of issues. */
export function seriesTotalApplies(seriesName: string | null | undefined, seriesKind: string | null | undefined): boolean {
  return seriesFieldsApply(seriesName) && seriesKind !== "periodical";
}

/** A chapter title that is only a track number ("Track 3", "03", "Part 2 of 9"). Mirrors book_metadata.numbered_chapter_count. */
const NUMBERED_CHAPTER_TITLE = /^\s*((track|disc|cd|part)\s*)?[#._-]*\s*[0-9]+(\s*(of|\/)\s*[0-9]+)?\s*$/i;

export function isNumberedChapterTitle(title: string | null | undefined): boolean {
  return typeof title === "string" && NUMBERED_CHAPTER_TITLE.test(title);
}

/** Fork. Chapter lists someone supplied or checked: edited by hand, from a metadata provider, or imported. */
const CHECKED_CHAPTER_SOURCES: readonly string[] = ["manual", "provider", "migration"];

/**
 * Fork. Whether an audiobook has real chapters: at least two, and either not mostly bare track numbers (the line the
 * chapter health page draws) or a list someone supplied or checked, since many books number their chapters "1", "2".
 */
export function hasRealAudiobookChapters(chapterCount: number, numberedChapterCount: number, source?: string | null): boolean {
  if (chapterCount < 2) return false;
  return numberedChapterCount < chapterCount * 0.8 || (source != null && CHECKED_CHAPTER_SOURCES.includes(source));
}

export const DEFAULT_METADATA_SCORE_WEIGHTS: MetadataScoreWeights = Object.fromEntries(
  Object.entries(METADATA_SCORE_FIELDS).map(([field, meta]) => [field, meta.defaultWeight]),
) as MetadataScoreWeights;

/**
 * A weight at or below zero removes the field from the score entirely, denominator included, so a
 * book missing it is not marked down. Mirrors the guard in MetadataScoreScorer.compute.
 */
export function isMetadataScoreFieldScoring(weight: number | null | undefined): boolean {
  return typeof weight === "number" && Number.isFinite(weight) && weight > 0;
}

/** Fork. The score for earned weight out of total weight, rounded down. Shared so the popup adds up exactly as the server does. */
export function metadataScoreFromWeights(earned: number, total: number): number {
  if (total <= 0) return 0;
  return Math.floor((earned / total) * 100);
}

/** Sum of every scoring weight. This is the denominator the server divides by. */
export function totalMetadataScoreWeight(weights: MetadataScoreWeights): number {
  return Object.values(weights).reduce((sum, weight) => (isMetadataScoreFieldScoring(weight) ? sum + weight : sum), 0);
}

export type MetadataScoreRecalculationState = "idle" | "running" | "completed" | "failed";

/** Fork. `rules_update`: the server recalculates every book by itself when a release changes how the score is worked out. */
export type MetadataScoreRecalculationTrigger = "manual" | "weights_update" | "rules_update";

/** Fork. Wire shape of POST /books/:id/metadata-score: the book's score, worked out again and saved. */
export interface BookMetadataScoreResponse {
  metadataScore: number | null;
}

/**
 * Wire shape of GET /metadata-score/recalculate/status. Timestamps are ISO strings here; the
 * service holds them as Date instances before serialization.
 */
export interface MetadataScoreRecalculationStatus {
  state: MetadataScoreRecalculationState;
  trigger: MetadataScoreRecalculationTrigger | null;
  startedAt: string | null;
  endedAt: string | null;
  processed: number;
  succeeded: number;
  failed: number;
  error: string | null;
}
