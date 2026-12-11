import type { SkipScene } from '@bookorbit/types';

import type { QuotedScene } from './scene-skip-prompt';

/** A passage of story text: what the model reads, and the raw section text it came from. */
export interface LocatablePassage {
  s: number;
  /** Raw offsets of the passage in its section's text. */
  start: number;
  end: number;
  /** The model input: flattened lines joined with line breaks. */
  text: string;
  /** The section's raw text from `start` to `end`, where quotes are placed. */
  raw: string;
  /** Where blocks such as paragraphs start in `raw`. The raw text has no break there, but the model's lines do. */
  breaks?: readonly number[];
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
/** Characters the flattened model text leaves out, so they never split a word in the raw text. */
const INVISIBLE = /[\u200B\u00AD\u2060\uFEFF]/;

interface Folded {
  text: string;
  /** For each folded character, its index in the source text. */
  index: number[];
}

/** Lower case, straight quotes, single spaces and no other punctuation, with a map back to the source. */
function fold(source: string, breaks: readonly number[] = []): Folded {
  const chars: string[] = [];
  const index: number[] = [];
  const blockStarts = new Set(breaks);
  let space = true;
  for (let i = 0; i < source.length; i++) {
    if (blockStarts.has(i) && !space) {
      chars.push(' ');
      index.push(i);
      space = true;
    }
    if (INVISIBLE.test(source[i])) continue;
    const c = source[i]
      .toLowerCase()
      .replace(/[‘’‚‛′]/, "'")
      .replace(/[“”„‟″]/, '"');
    if (/[\p{L}\p{N}']/u.test(c)) {
      for (let k = 0; k < c.length; k++) {
        chars.push(c[k]);
        index.push(i);
      }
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
export function findQuote(text: string, quote: string, keep: 'start' | 'end', breaks: readonly number[] = []): { from: number; to: number } | null {
  const hay = fold(text, breaks);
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
 * of the passage. The sentences kept are the book's own words, flattened.
 */
export function locateScenes(passage: LocatablePassage, quoted: readonly QuotedScene[]): FoundScene[] {
  const raw = passage.raw;
  const breaks = passage.breaks ?? [];
  const flat = (from: number, to: number) =>
    breaks
      .filter((at) => at > from && at < to)
      .reduceRight((text, at) => `${text.slice(0, at - from)} ${text.slice(at - from)}`, raw.slice(from, to))
      .replace(/\s+/g, ' ')
      .replace(/[\u200B\u00AD\u2060\uFEFF]/g, '')
      .trim();
  return quoted.flatMap((scene): FoundScene[] => {
    const first = findQuote(raw, scene.first, 'start', breaks);
    if (!first) return [];
    const after = breaks.map((at) => at - first.from).filter((at) => at > 0);
    const found = scene.last ? findQuote(raw.slice(first.from), scene.last, 'end', after) : null;
    const last = found ? { from: first.from + found.from, to: first.from + found.to } : null;
    const lastLine = passage.text.slice(passage.text.lastIndexOf('\n') + 1).trim();
    return [
      {
        section: passage.s,
        start: passage.start + first.from,
        endSection: passage.s,
        end: last ? passage.start + last.to : passage.end,
        first: flat(first.from, first.to),
        last: (last ? flat(last.from, last.to) : lastLine).slice(-300),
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
