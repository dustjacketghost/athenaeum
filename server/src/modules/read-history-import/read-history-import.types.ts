import type { ReadHistoryImportedStatus, ReadStatus } from '@bookorbit/types';

/** One book's history from another app, in the shape every import source produces. */
export interface ExternalReadRecord {
  key: string;
  title: string | null;
  authors: string[];
  isbns: string[];
  asin: string | null;
  statusLabel: string;
  status: ReadHistoryImportedStatus | null;
  /** Oldest first. Finished reads carry a finish date; the last entry may be the current, unfinished one. */
  reads: Array<{ startedOn: string | null; finishedOn: string | null }>;
  progressPercent: number | null;
  /** Where an audiobook listener stopped, counted from the start of the book. */
  positionSeconds: number | null;
  sourceRating: number | null;
}

export interface ReadHistoryLocalBook {
  bookId: number;
  primaryFileId: number | null;
  primaryFileFormat: string | null;
  title: string | null;
  isbn13: string | null;
  isbn10: string | null;
  audibleId: string | null;
  /** Always null: present so the Hardcover title and author matcher accepts these books. */
  hardcoverMetadataId: null;
  authors: string[];
  status: ReadStatus | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  progress: number | null;
  rating: number | null;
}
