import type { BookDockMetadata } from "./book-dock";

/** Fork. Where a set of original details was read from. */
export type BookOriginalDetailsSource = "file" | "audiobookshelf";

export interface BookOriginalDetails {
  source: BookOriginalDetailsSource;
  metadata: BookDockMetadata;
}

/** Fork. One format of a book as it was in the Book Dock, before filing renamed it. */
export interface BookOriginal {
  /** The first file's id, unique within the list. */
  fileId: number;
  format: string | null;
  fileName: string;
  /** More than one for an audiobook in many tracks, where `fileName` is the first. */
  fileCount: number;
  folder: string | null;
  filedAt: string;
  details: BookOriginalDetails[];
}

export interface BookOriginalsResponse {
  items: BookOriginal[];
}
