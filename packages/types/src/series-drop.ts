import type { ReadStatus } from "./book";

/**
 * Fork. What abandoning a book did to the rest of its series, answered by `POST /books/:id/series-drop`.
 * Everything is empty when nothing changed, such as for a book without a series.
 */
export type SeriesDropResult = {
  seriesName: string | null;
  /** Later books of the series this call marked Not Interested. */
  markedBookIds: number[];
  /** Whether the series was followed in New Releases until now. */
  unfollowed: boolean;
};

/** Answered by `DELETE /books/:id/series-drop`. */
export type SeriesDropUndoResult = {
  /** Books whose earlier status is back. One given another status since keeps it and is left out. */
  restored: { bookId: number; status: ReadStatus }[];
};
