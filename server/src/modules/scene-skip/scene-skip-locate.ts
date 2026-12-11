import type { SkipScene } from '@bookorbit/types';

import type { QuotedScene } from './scene-skip-prompt';

/** A passage of story text, with its lines' offsets in the section's raw text. */
export interface LocatablePassage {
  s: number;
  start: number;
  end: number;
  lines: ReadonlyArray<{ at: number; text: string }>;
}

/** A section's story range, in reading order, for turning offsets into a share of the book. */
export interface StoryRange {
  s: number;
  start: number;
  end: number;
}

/** Scenes closer than this many characters are one scene, such as one cut by a passage break. */
const MERGE_GAP = 400;
/** How much of a quote to look for when the whole of it is not found, since models trim or reword the far end. */
const PARTIAL = 60;
/** Punctuation that closes a sentence, kept with a found quote although folding drops it. */
const CLOSING = /[.!?…"'”’)\]]/;

interface Folded {
  text: string;
  /** For each folded character, its index in the source text. */
  index: number[];
}

/** Lower case, straight quotes, single spaces and no other punctuation, with a map back to the source. */
function fold(source: string): Folded {
  const chars: string[] = [];
  const index: number[] = [];
  let space = true;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
      .toLowerCase()
      .replace(/[‘’‚‛′]/, "'")
      .replace(/[“”„‟″]/, '"');
    if (/[\p{L}\p{N}']/u.test(c)) {
      chars.push(c);
      index.push(i);
      space = false;
    } else if (!space) {
      chars.push(' ');
      index.push(i);
      space = true;
    }
  }
  return { text: chars.join(''), index };
}

/** Where [quote] is in [text]: its start and end offsets, or null. Tries the quote's start or end alone when the whole is not there. */
export function findQuote(text: string, quote: string, keep: 'start' | 'end'): { from: number; to: number } | null {
  const hay = fold(text);
  const needle = fold(quote).text.trim();
  if (needle.length === 0) return null;
  const tries = [needle];
  if (needle.length > PARTIAL) tries.push(keep === 'start' ? needle.slice(0, PARTIAL).trim() : needle.slice(-PARTIAL).trim());
  for (const attempt of tries) {
    const at = hay.text.indexOf(attempt);
    if (at < 0) continue;
    let to = hay.index[at + attempt.length - 1] + 1;
    while (to < text.length && CLOSING.test(text[to])) to++;
    return { from: hay.index[at], to };
  }
  return null;
}

/** The raw section offset of an offset in the passage's joined lines. */
function rawOffset(passage: LocatablePassage, offset: number): number {
  let lineStart = 0;
  for (let i = 0; i < passage.lines.length; i++) {
    const line = passage.lines[i];
    const lineEnd = lineStart + line.text.length;
    if (offset <= lineEnd) {
      const next = passage.lines[i + 1]?.at ?? passage.end;
      return Math.min(line.at + (offset - lineStart), next);
    }
    lineStart = lineEnd + 1;
  }
  return passage.end;
}

export function passageText(passage: LocatablePassage): string {
  return passage.lines.map((line) => line.text).join('\n');
}

export interface FoundScene {
  section: number;
  start: number;
  endSection: number;
  end: number;
  first: string;
  last: string;
}

/**
 * Places a passage's quoted scenes in its section's raw text. A scene whose first sentence cannot
 * be found is dropped; one whose last sentence cannot be found, or is still going, runs to the end
 * of the passage.
 */
export function locateScenes(passage: LocatablePassage, quoted: readonly QuotedScene[]): FoundScene[] {
  const text = passageText(passage);
  return quoted.flatMap((scene): FoundScene[] => {
    const first = findQuote(text, scene.first, 'start');
    if (!first) return [];
    const after = text.slice(first.from);
    const last = scene.last ? findQuote(after, scene.last, 'end') : null;
    const endInText = last ? first.from + last.to : text.length;
    const lastText = last ? scene.last! : text.slice(Math.max(first.from, text.lastIndexOf('\n', text.length - 2) + 1)).trim();
    return [
      {
        section: passage.s,
        start: rawOffset(passage, first.from),
        endSection: passage.s,
        end: last ? rawOffset(passage, endInText) : passage.end,
        first: text.slice(first.from, first.to),
        last: lastText.slice(-300),
      },
    ];
  });
}

/** How far through the book's story text a raw section offset is, from 0 to 1. */
export function storyFraction(ranges: readonly StoryRange[], section: number, offset: number): number {
  const total = ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
  if (total <= 0) return 0;
  let before = 0;
  for (const range of ranges) {
    if (range.s === section) {
      const within = Math.min(Math.max(offset, range.start), range.end) - range.start;
      return Math.min(1, (before + within) / total);
    }
    before += range.end - range.start;
  }
  return Math.min(1, before / total);
}

/** Scenes in reading order with their shares of the book, neighbours closer than `MERGE_GAP` joined into one. */
export function finishScenes(found: readonly FoundScene[], ranges: readonly StoryRange[]): SkipScene[] {
  const total = ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
  const at = (section: number, offset: number) => storyFraction(ranges, section, offset) * total;
  const sorted = [...found].sort((a, b) => at(a.section, a.start) - at(b.section, b.start));
  const merged: FoundScene[] = [];
  for (const scene of sorted) {
    const previous = merged.at(-1);
    if (previous && at(scene.section, scene.start) - at(previous.endSection, previous.end) < MERGE_GAP) {
      if (at(scene.endSection, scene.end) > at(previous.endSection, previous.end)) {
        merged[merged.length - 1] = { ...previous, endSection: scene.endSection, end: scene.end, last: scene.last };
      }
      continue;
    }
    merged.push(scene);
  }
  return merged.map((scene) => ({
    ...scene,
    from: storyFraction(ranges, scene.section, scene.start),
    to: storyFraction(ranges, scene.endSection, scene.end),
  }));
}
