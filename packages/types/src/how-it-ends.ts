/** Fork: what happens in the rest of a book someone stopped reading, written by the AI connection from the part they did not read. */

export type HowItEndsState = "none" | "running" | "ready" | "failed";

/** A chapter the summary can start from. */
export interface HowItEndsSection {
  /** The ebook section, as story guides count them. */
  section: number;
  title: string | null;
}

/** `GET books/:bookId/how-it-ends`. The summary is the caller's own: it starts where they stopped. */
export interface HowItEndsStatus {
  state: HowItEndsState;
  /** The book, or a linked edition the caller can see, has an ebook that can be read. */
  hasEbook: boolean;
  /** The caller may have one written, which uses the AI connection. */
  canWrite: boolean;
  /** How far the caller got, from 0 to 1; null when they have not started the book. */
  progress: number | null;
  /** The chapters to start from; empty until the ebook's text has been read once. */
  sections: HowItEndsSection[];
  /** The chapter the caller stopped in, as far as it can be worked out. */
  stoppedIn: number | null;
  /** The chapter the kept summary starts from. */
  from: number | null;
  /** The ending and the reveals, first. */
  ending: string | null;
  /** What happens from there to the end, in order, one entry per paragraph. */
  story: string[];
  /** Stretches of the book read so far, and in all, while one is being written. */
  done: number;
  total: number;
  /** Stretches the model would not read, so the summary has a gap there. */
  missed: number;
  error: string | null;
  writtenAt: string | null;
}

/** `POST books/:bookId/how-it-ends`: writes the summary, or writes it again. */
export interface HowItEndsRequest {
  /** The chapter to start from; where the caller stopped when left out. */
  from?: number;
}

/** `GET books/:bookId/how-it-ends/estimate?from=`: what writing it would cost. */
export interface HowItEndsEstimate {
  /** The chapter it would start from. */
  from: number;
  /** Dollars; null when the models' prices are not known. */
  cost: number | null;
}
