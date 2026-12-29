import type { StorygraphPendingLink, StorygraphRefusal } from "./storygraph";

/** Fork: StoryGraph average ratings, read through the StoryGraph sign-in that sync uses. */

/** The provider key StoryGraph ratings are stored under, beside the metadata providers' ratings. */
export const STORYGRAPH_RATING_PROVIDER = "storygraph";

/** How the last look at a book on StoryGraph ended. */
export type StorygraphRatingOutcome = "rated" | "unrated" | "no_match" | "failed";

/** Why a pass stopped early: the sign-in ran out, or StoryGraph kept turning requests away. */
export type StorygraphRatingsStopReason = "session_expired" | "blocked";

export interface StorygraphRatingsRun {
  trigger: "manual" | "scheduled";
  startedAt: string;
  finishedAt: string | null;
  cancelled: boolean;
  stoppedReason: StorygraphRatingsStopReason | null;
  processed: number;
  rated: number;
  unrated: number;
  noMatch: number;
  failed: number;
}

export interface StorygraphRatingsStatus {
  /** The person's switch. On unless they turned it off. */
  enabled: boolean;
  /** StoryGraph is connected and the person may use it. */
  connected: boolean;
  running: boolean;
  /** The pass in progress, else the last one since the server started. */
  run: StorygraphRatingsRun | null;
  /** Books whose StoryGraph rating this person's passes have saved. */
  ratedBooks: number;
  /** Set while StoryGraph turns this person's requests away. */
  refusal: StorygraphRefusal | null;
  /** Links waiting for StoryGraph to answer. */
  waitingLinks: number;
}

export interface UpdateStorygraphRatingsSettingsPayload {
  enabled: boolean;
}

export interface StorygraphBookRating {
  bookId: number;
  /** Shown only when StoryGraph is connected and the person's switch is on. */
  available: boolean;
  storygraphBookId: string | null;
  rating: number | null;
  outcome: StorygraphRatingOutcome | null;
  checkedAt: string | null;
  pendingLink: StorygraphPendingLink | null;
}
