import type { SeriesIndex } from "./series-index";
import type { StoryGuidePayloadV1 } from "./story-guide-payload";

/**
 * Fork: a short recap of a book, written once from its story guide by the AI connection and shared
 * by everyone who can see the book.
 */
export interface StoryRecap {
  text: string;
  writtenAt: string;
  /** The guide was rebuilt after the recap was written; Write again is offered. */
  outdated: boolean;
}

/** Fork: an earlier book of a series, as "Previously in this series" lists it. */
export interface SeriesRecapBook {
  bookId: number;
  title: string | null;
  seriesIndex: SeriesIndex | null;
  /** The book has a finished story guide. */
  hasGuide: boolean;
  recap: StoryRecap | null;
}

export interface SeriesRecapSeries {
  seriesId: number;
  seriesName: string;
  /** This book's place in the series. */
  seriesIndex: SeriesIndex | null;
  /** Earlier books, oldest first, the nearest ones only when the series is long. */
  earlier: SeriesRecapBook[];
}

/** Fork: `GET books/:bookId/series-recap`. */
export interface SeriesRecapResponse {
  series: SeriesRecapSeries[];
  /** The caller may write recaps, which uses the AI connection. */
  canWrite: boolean;
}

/** Fork: `GET books/:bookId/story-guide/content`, a book's story guide for the web app. */
export interface StoryGuideWebContent {
  bookId: number;
  fileId: number;
  guide: StoryGuidePayloadV1;
}

/** Fork: how many earlier books "Previously in this series" lists at most. */
export const SERIES_RECAP_MAX_EARLIER = 10;
