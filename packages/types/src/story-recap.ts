import type { SeriesIndex } from "./series-index";
import type { StoryGuidePayloadV1 } from "./story-guide-payload";
import type { StoryGuideEntityKind, StoryGuideTieGroup } from "./story-guide-ties";

/**
 * Fork: a short recap of a book, written once from its story guide by the AI connection and shared
 * by everyone who can see the book.
 */
export interface StoryRecap {
  text: string;
  writtenAt: string;
  /** The guide was rebuilt after the recap was written; Write again is offered. */
  outdated: boolean;
}

/** Fork: a tie of a cast member, read from that member's side. */
export interface StoryCastTie {
  type: string;
  /** The member is the tie's `a`, so it reads "<label> <other>". */
  outgoing: boolean;
  symmetric: boolean;
  group: StoryGuideTieGroup | null;
  /** The guide's English label, for a type a client does not know. */
  label: string;
  otherName: string;
}

/**
 * Fork: someone a recap may name, as the book's story guide leaves them at its end, so a reader can
 * tap a name and see who they are. Only finished books have a cast, so nothing here is a spoiler.
 */
export interface StoryCastMember {
  name: string;
  kind: StoryGuideEntityKind;
  /** Other names the guide knows them by. */
  aliases: string[];
  note: string | null;
  /** The most telling ties first: those with the book's main characters. */
  ties: StoryCastTie[];
}

/** Fork: an earlier book of a series, as "Previously in this series" lists it. */
export interface SeriesRecapBook {
  bookId: number;
  title: string | null;
  seriesIndex: SeriesIndex | null;
  /** The book has a finished story guide. */
  hasGuide: boolean;
  recap: StoryRecap | null;
  /** The people and groups of the book's guide, for tappable names; empty without a recap. */
  cast: StoryCastMember[];
}

/** Fork: one recap of all the earlier books of a series together, written from their own recaps. */
export interface SeriesStorySoFar {
  text: string;
  writtenAt: string;
  /** A book recap was written or rewritten since; Write again is offered. */
  outdated: boolean;
  /** How many book recaps it was written from. */
  bookCount: number;
}

export interface SeriesRecapSeries {
  seriesId: number;
  seriesName: string;
  /** This book's place in the series. */
  seriesIndex: SeriesIndex | null;
  /** Earlier books, oldest first, the nearest ones only when the series is long. */
  earlier: SeriesRecapBook[];
  storySoFar: SeriesStorySoFar | null;
}

/** Fork: `GET books/:bookId/series-recap`. */
export interface SeriesRecapResponse {
  series: SeriesRecapSeries[];
  /** The caller may write recaps, which uses the AI connection. */
  canWrite: boolean;
}

/** Fork: `GET books/:bookId/story-guide/content`, a book's story guide for the web app. */
export interface StoryGuideWebContent {
  bookId: number;
  fileId: number;
  guide: StoryGuidePayloadV1;
}

/** Fork: "The story so far" needs this many earlier books with recaps. */
export const STORY_SO_FAR_MIN_BOOKS = 2;

/** Fork: how many earlier books "Previously in this series" lists at most. */
export const SERIES_RECAP_MAX_EARLIER = 10;

/** Fork: `GET books/:bookId/previously`, the recap the app reads aloud before a later book of a series. */
export interface PreviouslyAnswer {
  /** Null while no earlier book of the series has a recap. */
  recap: { seriesName: string; bookTitle: string | null; text: string } | null;
  /** The nearest earlier book with a story guide but no recap, when the caller may write one. */
  writable: { bookId: number; title: string | null } | null;
  /** A text-to-speech voice is set up on the server for this reader. */
  voiceReady: boolean;
  /** The audio is already made, so playing it costs nothing. */
  audioReady: boolean;
}

/** Fork: `GET recap-audio/voice`, the server voice the app's recaps and "Listen" buttons use. */
export interface RecapVoiceAnswer {
  /** False when no text-to-speech voice is set up, so the app uses the phone's own voice. */
  ready: boolean;
  /** The provider's name as the admin entered it, such as "OpenAI". */
  provider: string | null;
  /** The provider's id, for `GET tts/voices?providerId=`. */
  providerId: string | null;
  voice: string | null;
  /**
   * True when the reader picked a voice just for recaps (`PUT recap-audio/voice`); false when it
   * follows their read-aloud voice from Settings > Text-to-Speech.
   */
  own: boolean;
}
