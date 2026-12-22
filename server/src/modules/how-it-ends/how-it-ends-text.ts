import type { TextStepResult } from '../story-guides/pipeline/text-step';

/** Where the reader stopped, as far as their progress tells. */
export interface StoppedAt {
  /** How far through the book, from 0 to 1. */
  fraction: number;
  /** The ebook section they were in, when their position is in this very file. */
  section: number | null;
  /** The position is of another copy, such as the audiobook, so it only lands near the same words. */
  estimated: boolean;
}

/** A story section as far as placing a stopping point needs it. */
export interface PlaceableSection {
  s: number;
  start: number;
  end: number;
}

export interface StartPoint {
  section: number;
  /** Where in the section's raw text to start: its beginning, unless it is very long. */
  offset: number;
}

/** An estimated position starts this much of the book earlier, so nothing unheard is left out. */
const ESTIMATE_MARGIN = 0.02;
/** Some ebooks keep many chapters in one section; past this length it is not read again from its beginning. */
const LONG_SECTION_CHARS = 40_000;
/** How far before the stopping point such a section starts. */
const LONG_SECTION_LEAD_CHARS = 6_000;
/** Text one request reads: about four thousand words of notes' worth, small enough for any model. */
export const CHUNK_CHARS = 36_000;

/** Where a summary starts for someone who stopped at `at`: the beginning of the chapter they were in. */
export function startPoint(sections: readonly PlaceableSection[], at: StoppedAt): StartPoint | null {
  const last = sections.at(-1);
  if (!last) return null;
  const total = sections.reduce((sum, section) => sum + section.end - section.start, 0);
  const wanted = Math.max(0, Math.min(1, at.fraction) - (at.estimated ? ESTIMATE_MARGIN : 0)) * total;
  let before = 0;
  let guess: { section: PlaceableSection; into: number } = { section: last, into: last.end - last.start };
  for (const section of sections) {
    const length = section.end - section.start;
    if (wanted < before + length) {
      guess = { section, into: wanted - before };
      break;
    }
    before += length;
  }
  const known = at.section === null ? null : (sections.find((section) => section.s >= at.section!) ?? last);
  const section = known ?? guess.section;
  const into = section.s === guess.section.s ? guess.into : 0;
  const long = section.end - section.start > LONG_SECTION_CHARS;
  return { section: section.s, offset: section.start + (long ? Math.max(0, Math.round(into) - LONG_SECTION_LEAD_CHARS) : 0) };
}

/** The story from `from` to its end, in stretches for one request each, with the chapter titles in place. */
export function unreadChunks(story: Pick<TextStepResult, 'chapters' | 'passages'>, from: StartPoint): string[] {
  const titles = new Map(story.chapters.map((chapter) => [chapter.s, chapter.title]));
  const first = story.passages.findIndex((passage) => passage.s > from.section || (passage.s === from.section && passage.end > from.offset));
  if (first < 0) return [];
  const chunks: string[] = [];
  let current = '';
  let section: number | null = null;
  for (const passage of story.passages.slice(first)) {
    const title = passage.s === section ? null : titles.get(passage.s);
    section = passage.s;
    const text = title ? `[Chapter: ${title}]\n${passage.text}` : passage.text;
    if (current && current.length + text.length > CHUNK_CHARS) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n${text}` : text;
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}
