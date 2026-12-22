import { describe, expect, it } from 'vitest';

import type { TextStepResult } from '../story-guides/pipeline/text-step';
import { CHUNK_CHARS, startPoint, unreadChunks } from './how-it-ends-text';

const sections = [
  { s: 2, start: 0, end: 1_000 },
  { s: 3, start: 0, end: 1_000 },
  { s: 4, start: 0, end: 1_000 },
  { s: 6, start: 0, end: 1_000 },
];

describe('startPoint', () => {
  it('starts at the beginning of the chapter the reader stopped in', () => {
    expect(startPoint(sections, { fraction: 0.6, section: null, estimated: false })).toEqual({ section: 4, offset: 0 });
  });

  it('trusts the section of a position in the same file over its percentage', () => {
    expect(startPoint(sections, { fraction: 0.6, section: 3, estimated: false })).toEqual({ section: 3, offset: 0 });
  });

  it('starts a little early for a position in another copy', () => {
    expect(startPoint(sections, { fraction: 0.51, section: null, estimated: true })).toEqual({ section: 3, offset: 0 });
  });

  it('takes the next story section for a position between two, and the last one past the end', () => {
    expect(startPoint(sections, { fraction: 0, section: 5, estimated: false })?.section).toBe(6);
    expect(startPoint(sections, { fraction: 1, section: 9, estimated: false })?.section).toBe(6);
    expect(startPoint(sections, { fraction: 1, section: null, estimated: false })?.section).toBe(6);
  });

  it('starts inside a section that holds many chapters', () => {
    const book = [{ s: 0, start: 100, end: 200_100 }];
    expect(startPoint(book, { fraction: 0.5, section: 0, estimated: false })).toEqual({ section: 0, offset: 94_100 });
  });

  it('has nowhere to start without sections', () => {
    expect(startPoint([], { fraction: 0.5, section: null, estimated: false })).toBeNull();
  });
});

function story(passages: { s: number; start: number; end: number; text: string }[]): Pick<TextStepResult, 'chapters' | 'passages'> {
  const chapter = (s: number, title: string | null) => ({ number: s, s, title, start: 0, end: 0, lines: [], parts: [] });
  return {
    chapters: [chapter(1, 'Amy'), chapter(2, null), chapter(3, 'Nick')],
    passages: passages.map((passage, at) => ({ id: `p${at}`, chapter: passage.s, part: 1, ...passage })),
  };
}

describe('unreadChunks', () => {
  const passages = [
    { s: 1, start: 0, end: 50, text: 'one' },
    { s: 1, start: 50, end: 90, text: 'two' },
    { s: 2, start: 0, end: 50, text: 'three' },
    { s: 3, start: 0, end: 50, text: 'four' },
  ];

  it('reads from the starting point to the end and names the chapters', () => {
    expect(unreadChunks(story(passages), { section: 1, offset: 60 })).toEqual(['[Chapter: Amy]\ntwo\nthree\n[Chapter: Nick]\nfour']);
  });

  it('leaves out everything before the starting chapter', () => {
    expect(unreadChunks(story(passages), { section: 3, offset: 0 })).toEqual(['[Chapter: Nick]\nfour']);
  });

  it('cuts a long rest into stretches', () => {
    const long = passages.map((passage) => ({ ...passage, text: 'x'.repeat(CHUNK_CHARS / 2) }));
    expect(unreadChunks(story(long), { section: 2, offset: 0 })).toHaveLength(2);
  });

  it('is empty past the last passage', () => {
    expect(unreadChunks(story(passages), { section: 4, offset: 0 })).toEqual([]);
  });
});
