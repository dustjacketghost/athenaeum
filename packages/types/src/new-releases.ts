/** Fork only: following authors and series for books that are not out yet. */
export const RELEASE_FOLLOW_KINDS = ["author", "series"] as const;
export type ReleaseFollowKind = (typeof RELEASE_FOLLOW_KINDS)[number];

export const NEW_RELEASE_FORMATS = ["ebook", "audiobook", "both"] as const;
export type NewReleaseFormat = (typeof NEW_RELEASE_FORMATS)[number];

/**
 * "suggest" lists a new book for the user to request; "request" files the request for them. Fork:
 * "series" files it for books of a followed series and suggests the rest (an author's other books).
 */
export const NEW_RELEASE_DELIVERIES = ["suggest", "request", "series"] as const;
export type NewReleaseDelivery = (typeof NEW_RELEASE_DELIVERIES)[number];

/** How long a book stays listed after it comes out. */
export const NEW_RELEASE_RETENTION_DAYS = [15, 30, 60, 90] as const;
export type NewReleaseRetentionDays = (typeof NEW_RELEASE_RETENTION_DAYS)[number];
export const DEFAULT_NEW_RELEASE_RETENTION_DAYS: NewReleaseRetentionDays = 30;

export interface ReleaseFollow {
  id: number;
  kind: ReleaseFollowKind;
  name: string;
  /** For a series, the author it was followed under. */
  authorHint: string | null;
  authorId: number | null;
  seriesId: number | null;
  /** For a series: its new books are requested for the user, whatever their New Releases setting says. */
  autoRequest: boolean;
  createdAt: string;
}

/** Ids of some books of a series on the book sites, to find the series there by id rather than by name. */
export interface SeriesSiteIds {
  hardcoverIds: string[];
  audibleAsins: string[];
}

/** The most ids of each site a follow keeps or a lookup is given. */
export const SERIES_SITE_IDS_LIMIT = 3;

export interface CreateReleaseFollowPayload extends Partial<SeriesSiteIds> {
  kind: ReleaseFollowKind;
  name: string;
  authorId?: number;
  seriesId?: number;
  /** For a series that is not in the library yet, its author, to tell it from a same-named series. */
  author?: string;
  /** Left out, an existing follow keeps what it has. */
  autoRequest?: boolean;
}

export interface UpdateReleaseFollowPayload {
  autoRequest: boolean;
}

export interface NewReleaseMatchedFollow {
  id: number;
  kind: ReleaseFollowKind;
  name: string;
}

export type NewReleaseUserState = "requested" | "dismissed" | null;

export interface NewReleaseItem {
  id: number;
  title: string;
  authors: string[];
  seriesName: string | null;
  seriesIndex: number | null;
  coverUrl: string | null;
  /** Full dates only, YYYY-MM-DD. Null when that format has no confirmed date. */
  ebookDate: string | null;
  audiobookDate: string | null;
  /** The earlier of the two confirmed dates. */
  releaseDate: string;
  /** Why it is listed: the follows of this user it matched. Fork: with each follow's id, for Unfollow. */
  matchedFollows: NewReleaseMatchedFollow[];
  state: NewReleaseUserState;
  /** Fork: each author, with their id when they are in the user's libraries (by name or alternate name). */
  authorLinks: { name: string; authorId: number | null }[];
  /** Fork: the series' id when it is in the user's libraries. */
  seriesId: number | null;
  /** Fork: ids for the book's pages on the sites that reported it, for link badges. */
  providerIds: NewReleaseProviderIds;
  isbn13: string | null;
  /** Audible's covers are square. Absent from older servers, as is `workKey`. */
  coverShape?: "square" | "portrait";
  /** The same book's cover in the other shape, when a site has one: the audiobook's beside the ebook's. */
  otherCoverUrl?: string | null;
  /** The key Discover's lists know the book by. */
  workKey?: string;
}

/** Fork: Hardcover's slug, the Audible and Amazon ASINs, and the Google Books id. */
export type NewReleaseProviderIds = Partial<Record<"hardcover" | "audible" | "amazon" | "google", string>>;

export interface NewReleasesServerSettings {
  defaultFormat: NewReleaseFormat;
  defaultDelivery: NewReleaseDelivery;
  /** Fork: only list books in this language (two-letter code), or "any". */
  language: string;
  /** Fork: also leave off books no source states a language for. */
  languageStrict: boolean;
}

export interface NewReleasesUserSettings {
  /** Null follows the server default. */
  delivery: NewReleaseDelivery | null;
  retentionDays: NewReleaseRetentionDays;
}

export interface ReleaseFollowCounts {
  author: number;
  series: number;
}

/** Which book sites the weekly check can use; false when the admin has it off or it has no key. */
export interface NewReleaseSourceStatus {
  hardcover: boolean;
  audible: boolean;
  google: boolean;
}

export interface ReleaseFollowPage {
  items: ReleaseFollow[];
  total: number;
}

export interface NewReleasesOverview {
  items: NewReleaseItem[];
  followCounts: ReleaseFollowCounts;
  sources: NewReleaseSourceStatus;
  server: NewReleasesServerSettings;
  user: NewReleasesUserSettings;
  /** The delivery in effect for this user after the server default is applied. */
  effectiveDelivery: NewReleaseDelivery;
  lastCheckedAt: string | null;
  checking: boolean;
  /** Followed names not looked up yet, so the page can say results are still coming. */
  pendingChecks: number;
}

export const NEW_RELEASE_REQUEST_FORMATS = ["ebook", "audiobook"] as const;
export type NewReleaseRequestFormat = (typeof NEW_RELEASE_REQUEST_FORMATS)[number];

/** Which formats to request a listed book in. */
export interface NewReleaseRequestPayload {
  /** Left out for the server's default formats. */
  formats?: NewReleaseRequestFormat[];
}

export interface NewReleaseRequestResult {
  /** The formats a request now exists for, new or one the user joined. */
  requested: NewReleaseRequestFormat[];
  /** Those requests, to follow or cancel. Absent from older servers. */
  requestIds?: number[];
}

/** What a listed book's card adds once it is opened, looked up then rather than for every book listed. */
export interface NewReleaseDetails {
  /** Basic HTML: paragraphs, bold, italics, lists and links. */
  description: string | null;
  narrators: string[];
  durationSeconds: number | null;
}

/** A user's own settings; a field left out is unchanged, and a null delivery follows the server default. */
export interface UpdateNewReleasesUserSettingsPayload {
  retentionDays?: NewReleaseRetentionDays;
  delivery?: NewReleaseDelivery | null;
}

/** Fork. What Follow all did: names the user once unfollowed are skipped unless asked for. */
export interface FollowAllResult {
  added: number;
  /** Names skipped because the user unfollowed them before. */
  skipped: number;
  /** Up to 20 of the skipped names, for the page to list. */
  skippedNames: string[];
}

/** Fork: the series pop-up on a request. Where one book of a series stands for this user. */
export const SERIES_BOOK_STATUSES = ["owned", "requested", "missing"] as const;
export type SeriesBookStatus = (typeof SERIES_BOOK_STATUSES)[number];

export interface SeriesBookItem {
  /** Stable id for this book within the series list, sent back to request it. */
  key: string;
  title: string;
  authors: string[];
  seriesIndex: number | null;
  coverUrl: string | null;
  /** When it came out (YYYY-MM-DD), when a source says. */
  releasedOn: string | null;
  /** When it comes out, for a book not out yet. */
  comingOn: string | null;
  comingSoon: boolean;
  /** "owned" when every format asked for is in the library, "requested" when the rest is requested. */
  status: SeriesBookStatus;
  /** The formats still to request; empty unless status is "missing". */
  missingFormats: NewReleaseRequestFormat[];
  /** A library copy to open, when there is one. */
  ownedBookId: number | null;
  /** A request to open, when there is one. */
  requestId: number | null;
}

export interface SeriesBooksResult {
  seriesName: string;
  /** The series' id when it is in the user's libraries, for Follow. */
  seriesId: number | null;
  books: SeriesBookItem[];
  /** The formats a book is requested in, from the New Releases "Format to request" setting. */
  formats: NewReleaseRequestFormat[];
  sources: NewReleaseSourceStatus;
  /** Sites that failed this time, so the list can say it may be incomplete. */
  failedSources: ("hardcover" | "audible" | "google")[];
  /** This user's follow of the series, or null. */
  follow: ReleaseFollow | null;
  /** The user's New Releases setting already requests new books of every series they follow. */
  autoRequestsAllSeries: boolean;
  /** Ids to follow the series with, so it is found by id from then on. */
  siteIds: SeriesSiteIds;
}

export interface SeriesBooksRequestPayload extends Partial<SeriesSiteIds> {
  name: string;
  author?: string;
  keys: string[];
}

export interface SeriesBooksRequestResult {
  /** Keys of the books a request was filed or joined for. */
  requested: string[];
  /** Keys of the books that could not be requested. */
  failed: string[];
}
