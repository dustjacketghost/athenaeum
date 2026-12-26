import type { CoverMedium } from "./book";

export const MISSING_RESOURCE_CATEGORIES = ["missing_books", "broken_covers", "orphaned_cover_dirs"] as const;
export type MissingResourceCategory = (typeof MISSING_RESOURCE_CATEGORIES)[number];

export const COVER_SWEEP_STATUSES = ["running", "completed", "failed"] as const;
export type CoverSweepStatus = (typeof COVER_SWEEP_STATUSES)[number];

export type CoverSweep = {
  status: CoverSweepStatus;
  processedBooks: number;
  totalBooks: number | null;
  progressPercent: number | null;
  brokenCovers: number;
  orphanedCoverDirs: number;
  orphanedBytes: number;
  /** True when either result list hit the retention cap; the counts still reflect everything found. */
  truncated: boolean;
  errorCode: string | null;
  startedAt: string;
  completedAt: string | null;
};

export type MissingResourcesSummary = {
  missingBooks: number;
  sweep: CoverSweep | null;
};

export type MissingBookEntry = {
  id: number;
  title: string | null;
  authors: string[];
  libraryId: number;
  libraryName: string;
  folderPath: string;
  formats: string[];
  updatedAt: string | null;
};

/** Fork: one of the books a "Book unavailable" notification names, as it stands now. */
export type UnavailableBook = {
  id: number;
  title: string | null;
  authors: string[];
  libraryId: number;
  libraryName: string;
  formats: string[];
  /** False once its files are back. */
  missing: boolean;
  /** Whether this viewer may remove the leftover entry from the library. */
  canRemove: boolean;
};

export type UnavailableBooksResult = {
  /** Books that are gone from the library, or that the viewer may not see, are left out. */
  items: UnavailableBook[];
};

/** What a "Book unavailable" notification remembers of each book, so it can still be named once it is gone. */
export type UnavailableBookRef = {
  id: number;
  title: string;
};

export const MAX_UNAVAILABLE_BOOK_REFS = 100;

export type BrokenCoverSlot = {
  medium: CoverMedium;
  source: "extracted" | "custom";
};

export type BrokenCoverEntry = {
  id: number;
  title: string | null;
  authors: string[];
  libraryId: number;
  libraryName: string;
  coverSource: "extracted" | "custom";
  /** The slots whose image is gone. Empty for a cover the upgrade has not moved into a slot yet. */
  slots: BrokenCoverSlot[];
};

export type OrphanedCoverDirEntry = {
  bookId: number;
  fileCount: number;
  sizeBytes: number;
  /** The slot folders it holds. Empty for a folder from before covers had slots. */
  media: CoverMedium[];
};

export type MissingResourcePage<TEntry> = {
  items: TEntry[];
  total: number;
  page: number;
  pageSize: number;
};

export type MissingResourceCleanupRequest = {
  bookIds?: number[];
  all?: boolean;
};

export type MissingResourceCleanupResult = {
  category: MissingResourceCategory;
  requested: number;
  cleaned: number;
  /** Entries that no longer qualified when the cleanup re-verified them. */
  skipped: number;
  /** Entries still matching after this pass. Cleaning "all" works in bounded passes; repeat until zero. */
  remaining: number;
  /**
   * Missing books kept because a content file is on disk again; a rescan of their library restores
   * them. Counted within `skipped`. Missing-book cleanup only; older servers omit it.
   */
  stillOnDisk?: number;
};
