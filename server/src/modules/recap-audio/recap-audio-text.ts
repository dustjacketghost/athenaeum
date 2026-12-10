import type { SeriesRecapResponse } from '@bookorbit/types';

/** Well under the synthesis route's 5,000-character limit, and under what OpenAI's speech API takes. */
export const RECAP_AUDIO_CHUNK_CHARS = 3_500;

export interface PreviouslyText {
  seriesName: string;
  /** The book the recap covers when it is one book's recap; null for "the story so far". */
  bookTitle: string | null;
  /** The recap as written, for the app to show. */
  text: string;
  /** What is read aloud. */
  spoken: string;
}

/**
 * What "Previously..." plays before a later book of a series: the story so far when it is up to
 * date, else the recap of the nearest earlier book that has one. Null when there is none yet.
 */
export function previouslyText(answer: SeriesRecapResponse): PreviouslyText | null {
  for (const series of answer.series) {
    const storySoFar = series.storySoFar;
    if (storySoFar && !storySoFar.outdated && storySoFar.text.trim()) {
      return {
        seriesName: series.seriesName,
        bookTitle: null,
        text: storySoFar.text,
        spoken: spokenRecap(series.seriesName, storySoFar.text),
      };
    }
    const nearest = [...series.earlier].reverse().find((book) => book.recap?.text.trim());
    if (nearest?.recap) {
      return {
        seriesName: series.seriesName,
        bookTitle: nearest.title,
        text: nearest.recap.text,
        spoken: spokenRecap(series.seriesName, nearest.recap.text),
      };
    }
  }
  return null;
}

/** The nearest earlier book that has a story guide but no recap, which the app may offer to write. */
export function writableEarlierBook(answer: SeriesRecapResponse): { bookId: number; title: string | null } | null {
  if (!answer.canWrite) return null;
  for (const series of answer.series) {
    const nearest = series.earlier.at(-1);
    if (nearest && !nearest.recap && nearest.hasGuide) return { bookId: nearest.bookId, title: nearest.title };
  }
  return null;
}

/** A recap as it reads aloud: list dashes and markdown marks dropped, every line a full sentence. */
export function spokenRecap(seriesName: string, text: string): string {
  const lines = text
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*[-*•]\s+/, '')
        .replace(/[*_#`]/g, '')
        .trim(),
    )
    .filter((line) => line.length > 0)
    .map((line) => (/[.!?:"')\]]$/.test(line) ? line : `${line}.`));
  return [`Previously in ${seriesName}.`, ...lines].join('\n');
}

/** Splits [text] at line and sentence ends into pieces no longer than [max]. */
export function recapChunks(text: string, max: number = RECAP_AUDIO_CHUNK_CHARS): string[] {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.trim().length > 0);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    for (const piece of hardSplit(sentence.trim(), max)) {
      if (current && current.length + 1 + piece.length > max) {
        chunks.push(current);
        current = piece;
      } else {
        current = current ? `${current} ${piece}` : piece;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function hardSplit(sentence: string, max: number): string[] {
  if (sentence.length <= max) return [sentence];
  const pieces: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const cut = rest.lastIndexOf(' ', max);
    const at = cut > max / 2 ? cut : max;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}
