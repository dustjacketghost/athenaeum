import type { BookRequestMediaKind, BookRequestStatus } from "./book-request";
import type { DiscoverSuggestion, DiscoveryHideReason, DiscoveryWork } from "./discover";
import type { NewReleaseRequestFormat } from "./new-releases";

/** Fork only: requests made from Discover and one hidden list for both of its shelves. */

/** Ask for a suggested book in one step. */
export interface DiscoverRequestPayload {
  work: DiscoveryWork;
  /** Left out, the server's default format for requests is used. */
  formats?: NewReleaseRequestFormat[];
  /** Where the files should land, for a server with several libraries and no default one. */
  libraryId?: number;
  /** `YYYY-MM-DD`, when the suggestion gave one. */
  releaseDate?: string;
}

/**
 * `requested`: filed, with the ids to follow or cancel. `choose`: nothing was filed because the
 * server cannot tell where the book should go or refused the request as it stands, so the reader
 * has to pick; the choices are sent back with `formats` and `libraryId` filled in.
 */
export type DiscoverRequestResult =
  | { outcome: "requested"; requested: NewReleaseRequestFormat[]; requestIds: number[] }
  | { outcome: "choose"; reason: string; formats: NewReleaseRequestFormat[]; libraries: { id: number; name: string }[] };

/** How far back the Requested list in Discover goes. The Requests page keeps everything. */
export const DISCOVER_REQUESTED_DAYS = 30;

export interface DiscoverRequestedFormat {
  id: number;
  mediaKind: BookRequestMediaKind;
  status: BookRequestStatus;
  /** The reader may still cancel it, or leave it when somebody else made it. */
  canCancel: boolean;
}

export interface DiscoverRequestedBook {
  title: string;
  authors: string[];
  seriesName: string | null;
  seriesIndex: number | null;
  coverUrl: string | null;
  requestedAt: string;
  /** One per format asked for, the ebook first. Never empty. */
  requests: DiscoverRequestedFormat[];
}

/** Books the reader asked for from Discover, newest first. */
export interface DiscoverRequestedPage {
  books: DiscoverRequestedBook[];
  total: number;
  nextOffset?: number;
}

export interface DiscoverRequestIdsPayload {
  requestIds: number[];
}

export interface DiscoverCancelRequestsResult {
  cancelled: number[];
  failed: number[];
}

/** One hidden book, from either shelf. */
export interface DiscoverHiddenBook {
  /** Sent back to show the book again. */
  key: string;
  workKey: string;
  title: string;
  authors: string[];
  seriesName: string | null;
  seriesIndex: string | null;
  coverUrl: string | null;
  coverShape: DiscoverSuggestion["coverShape"];
  reason: DiscoveryHideReason;
  hiddenAt: string;
}

/** Everything hidden on For you and Coming soon, newest first. */
export interface DiscoverHiddenBooksPage {
  books: DiscoverHiddenBook[];
  total: number;
  nextOffset?: number;
}

export interface DiscoverRestoreHiddenPayload {
  key: string;
}
