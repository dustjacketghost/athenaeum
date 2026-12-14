/** Fork: books marked as having explicit sexual content, and why. */

/** Who last decided: a person, the scene skip scan, or the book folder's metadata.json. */
export type ExplicitSource = "manual" | "scene_skip" | "file";

export interface BookExplicitInfo {
  explicit: boolean;
  /** Null when nothing has marked the book either way. */
  source: ExplicitSource | null;
  updatedAt: string | null;
}

export interface SetBookExplicitRequest {
  explicit: boolean;
}

/** One passage the scene skip scan flagged, with where to open it in the reader. */
export interface ExplicitScenePassage {
  /** The section's title, or null when the EPUB gives it none. */
  chapter: string | null;
  /** How far through the book the passage starts, from 0 to 100. */
  percent: number;
  first: string;
  /** Null when the passage could not be placed in the file. */
  cfi: string | null;
}

/** The passages a finished scan of the book's EPUB flagged, for a person to check. */
export interface SceneSkipPassages {
  fileId: number | null;
  scannedAt: string | null;
  passages: ExplicitScenePassage[];
}

/** How many books the bulk change actually changed; books already set that way are left alone. */
export interface BulkSetExplicitResult {
  changed: number;
}
