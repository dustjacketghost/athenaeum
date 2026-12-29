export type StorygraphSyncDisabledReason = "permission_denied" | "missing_cookies" | "user_disabled";
export type StorygraphBookSyncMode = "all_eligible" | "selected_only";

export interface StorygraphSettings {
  cookiesConfigured: boolean;
  enabled: boolean;
  effectiveEnabled: boolean;
  disabledReason: StorygraphSyncDisabledReason | null;
  bookSyncMode: StorygraphBookSyncMode;
  autoSyncOnStatusChange: boolean;
  autoSyncOnProgressUpdate: boolean;
  /** Books in these libraries never sync unless included one by one. */
  excludedLibraryIds: number[];
  lastSyncedAt: string | null;
}

export interface UpsertStorygraphSettingsPayload {
  sessionCookie?: string;
  rememberToken?: string;
  enabled?: boolean;
  bookSyncMode?: StorygraphBookSyncMode;
  autoSyncOnStatusChange?: boolean;
  autoSyncOnProgressUpdate?: boolean;
  excludedLibraryIds?: number[];
}

export interface StorygraphCookieValidationResult {
  valid: boolean;
}

export type StorygraphSyncRunStatus = "running" | "completed" | "failed" | "cancelled";

export interface StorygraphSyncPendingSummary {
  totalBooks: number;
  pendingBooks: number;
}

export type StorygraphBookSyncOverride = "included" | "excluded" | null;

export type StorygraphBookSyncEffectiveReason =
  StorygraphSyncDisabledReason | "global_disabled" | "not_selected" | "excluded" | "library_excluded" | "unread" | "unsupported_status";

export interface StorygraphBookSyncState {
  bookId: number;
  syncOverride: StorygraphBookSyncOverride;
  syncEnabled: boolean;
  canSyncNow: boolean;
  effectiveReason: StorygraphBookSyncEffectiveReason | null;
  lastSyncedAt: string | null;
  syncError: string | null;
}

export interface UpdateStorygraphBookSyncPayload {
  syncEnabled: boolean;
}

export interface StorygraphBookSyncNowResult {
  result: "synced" | "skipped" | "failed";
  state: StorygraphBookSyncState;
}

export interface StorygraphActiveSyncStatus {
  runId: number;
  syncedBooks: number;
  skippedBooks: number;
  failedBooks: number;
  processedBooks: number;
  totalBooks: number;
  status: StorygraphSyncRunStatus;
}

export interface StorygraphSyncFailure {
  bookId: number;
  title: string;
  authorName: string | null;
  syncError: string;
  lastAttemptAt: string | null;
}

export interface StorygraphEdition {
  id: string;
  title: string;
  format: string;
  pages: number | null;
  isAudio: boolean;
  language: string | null;
  isbn: string | null;
  publisher: string | null;
  publicationDate: string | null;
  coverUrl: string | null;
}

export interface StorygraphLinkedBook {
  bookId: number;
  title: string | null;
  authorName: string | null;
  storygraphBookId: string | null;
  matchMethod: string | null;
  matchError: string | null;
  /** Fork: a link StoryGraph has not confirmed yet. */
  pendingLink: StorygraphPendingLink | null;
}

/** Fork: `not_found` is a saved link StoryGraph later answered it has no book for. */
export type StorygraphPendingLinkStatus = "waiting" | "not_found";

/** Fork: a link kept while StoryGraph turns requests away. The book keeps its current link until this one goes through. */
export interface StorygraphPendingLink {
  storygraphBookId: string;
  status: StorygraphPendingLinkStatus;
  savedAt: string;
}

/** Fork: how StoryGraph turned requests away: its bot check, a plain no, too many requests, its own error, silence, or an ended sign-in. */
export type StorygraphRefusalReason = "bot_check" | "refused" | "rate_limited" | "down" | "no_answer" | "signed_out";

export interface StorygraphRefusal {
  reason: StorygraphRefusalReason;
  /** The HTTP status StoryGraph gave, or null when there was none. */
  status: number | null;
  since: string;
  lastTriedAt: string;
  lastAnsweredAt: string | null;
  /** Null while signed out: only fresh cookies help then. */
  nextTryAt: string | null;
}

/** Fork: why StoryGraph gave no answer about a book, or `not_found` when it answered that it has no such book. */
export type StorygraphLookupFailure = "not_connected" | "session_expired" | "unavailable" | "not_found";

/** Fork: `matched` is a match found while sync is off, so nothing was sent to StoryGraph. */
export type StorygraphRematchResult = "synced" | "skipped" | "failed" | "matched" | StorygraphLookupFailure;

export interface StorygraphLinkResult {
  success: boolean;
  reason?: StorygraphLookupFailure;
  /** The link was kept and is tried again on its own. */
  saved?: boolean;
  storygraphBookId?: string;
  title?: string;
}
