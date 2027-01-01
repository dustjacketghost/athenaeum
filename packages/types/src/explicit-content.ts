/** Fork: books marked as having explicit sexual content, and why. */

/** Who last decided: a person, the scene skip scan, the book folder's metadata.json, or Romance.io's spice level. */
export type ExplicitSource = "manual" | "scene_skip" | "file" | "romance_io";

/** The key the Romance.io external provider registers under. */
export const ROMANCE_IO_PROVIDER_KEY = "romanceio";

/** Spice levels a book can be marked explicit from. 0 marks nothing. */
export const ROMANCE_IO_EXPLICIT_LEVELS = [0, 3, 4, 5] as const;
export type RomanceIoExplicitLevel = (typeof ROMANCE_IO_EXPLICIT_LEVELS)[number];
export const DEFAULT_ROMANCE_IO_EXPLICIT_LEVEL: RomanceIoExplicitLevel = 4;
export const ROMANCE_IO_EXPLICIT_LEVEL_KEY = "romance_io_explicit_from";

/** How a lookup went: a level was read, the book has none, Romance.io does not have the book, or it did not answer. */
export type RomanceIoCheckOutcome = "level" | "no_level" | "no_match" | "failed";

/** What is known about one book from Romance.io. "unchecked" also covers a look that got no answer. */
export type RomanceIoBookResult =
  | {
      state: "level";
      /** From 0 to 5. */
      level: number;
      /** Romance.io's own words for the level, such as "Explicit open door". */
      label: string;
      /** Null when the last look got no answer, so the level is from an earlier one. */
      checkedAt: string | null;
    }
  | { state: "no_level" | "no_match"; checkedAt: string }
  | { state: "unchecked" };

export interface RomanceIoExplicitStatus {
  fromLevel: RomanceIoExplicitLevel;
  /** Romance.io is switched on and usable, so books are being checked. */
  active: boolean;
  /** Romance.io stopped answering; checking goes on later by itself. */
  waiting: boolean;
  checked: number;
  total: number;
  /** Books marked by Romance.io that nobody has reviewed. */
  marked: number;
}

export interface SetRomanceIoExplicitLevelRequest {
  fromLevel: RomanceIoExplicitLevel;
}

export interface BookExplicitInfo {
  explicit: boolean;
  /** Null when nothing has marked the book either way. */
  source: ExplicitSource | null;
  updatedAt: string | null;
  /** Null when Romance.io is off and never looked at the book. */
  romanceIo: RomanceIoBookResult | null;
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
