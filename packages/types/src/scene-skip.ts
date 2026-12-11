/** Fork: finding sex scenes in a book's EPUB so the app can skip them in the audiobook. */

export const SCENE_SKIP_FEATURE = "scene-skip";

export type SceneSkipState = "none" | "running" | "ready" | "failed";

/** One scene, as a range of the EPUB's text. */
export interface SkipScene {
  /** The EPUB section (spine item) the scene starts in, as story guides count them. */
  section: number;
  /** Character offsets in that section's raw text. */
  start: number;
  /** The section the scene ends in, and the offset just past its last sentence there. */
  endSection: number;
  end: number;
  /** How far through the book's story text the scene starts and ends, from 0 to 1. */
  from: number;
  to: number;
  /** The scene's first and last sentences as the book has them, for finding it in the audio. */
  first: string;
  last: string;
}

/** A section's length, so the app can check its own copy of the EPUB lines up. */
export interface SceneSkipSection {
  section: number;
  chars: number;
  title: string | null;
}

export interface SceneSkipStatus {
  state: SceneSkipState;
  /** The EPUB the scenes are in; null when the book has none. */
  fileId: number | null;
  scenes: SkipScene[];
  sections: SceneSkipSection[];
  /** Passages read so far, and in all, while a scan runs. */
  done: number;
  total: number;
  error: string | null;
  scannedAt: string | null;
  /** Whether the caller may start a scan of this book. */
  canScan: boolean;
}

export interface SceneSkipScanRequest {
  /** The EPUB to scan; the book's first one when left out. */
  fileId?: number;
  /** Scan again even when a finished scan is kept. */
  again?: boolean;
}
