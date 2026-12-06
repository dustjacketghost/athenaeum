import type { StoryGuideEntity, StoryGuidePayloadV1, StoryGuideTie } from '@bookorbit/types';
import { describe, expect, it } from 'vitest';

import { canRecap, chapterLines, cleanRecap, finalNote, mainCharacters, storyRecapUser } from './story-recap-prompt';

function entity(key: string, kind: StoryGuideEntity['kind'], lines: string[] = [], profiles?: string[]): StoryGuideEntity {
  const at = { s: 0, o: 0, q: key };
  return {
    key,
    name: key.replace(/-/g, ' '),
    kind,
    names: [],
    joins: [],
    lines: lines.map((text) => ({ through: at, text })),
    ...(profiles ? { profiles: profiles.map((text) => ({ through: at, text })) } : {}),
    fixed: false,
  };
}

function tie(a: string, b: string, count = 1): StoryGuideTie {
  const at = { s: 0, o: 0, q: '' };
  return { key: `${a}|friend|${b}`, a, type: 'friend', b, label: 'is a friend of', at, quotes: [at], count, fixed: false };
}

type Guide = Pick<StoryGuidePayloadV1, 'sections' | 'entities' | 'ties' | 'summaries'>;

function guide(overrides: Partial<Guide> = {}): Guide {
  return {
    sections: [
      { s: 1, title: 'Chapter One', chars: 10, h: 'aa' },
      { s: 2, title: null, chars: 10, h: 'bb' },
    ],
    entities: [],
    ties: [],
    summaries: [
      { through: { s: 1, end: true }, text: 'Mara leaves the farm.' },
      { through: { s: 2, end: true }, text: 'She reaches the city.' },
    ],
    ...overrides,
  };
}

describe('mainCharacters', () => {
  it('ranks characters by ties, then lines, and leaves out places', () => {
    const entities = [entity('mara', 'character', ['a']), entity('tomas', 'character', ['a', 'b', 'c']), entity('city', 'place', ['a', 'b'])];
    const ranked = mainCharacters(entities, [tie('mara', 'tomas', 3), tie('mara', 'city', 2)]);
    expect(ranked.map((e) => e.key)).toEqual(['mara', 'tomas']);
  });

  it('keeps reading order when weights tie, and stops at the limit', () => {
    const entities = ['a', 'b', 'c'].map((key) => entity(key, 'character'));
    expect(mainCharacters(entities, [], 2).map((e) => e.key)).toEqual(['a', 'b']);
  });
});

describe('finalNote', () => {
  it('prefers the last profile, then the last line', () => {
    expect(finalNote(entity('x', 'character', ['first', 'second'], ['p1', 'p2']))).toBe('p2');
    expect(finalNote(entity('x', 'character', ['first', 'second']))).toBe('second');
    expect(finalNote(entity('x', 'character'))).toBeNull();
  });
});

describe('chapterLines', () => {
  it('names a chapter by its title when it has one', () => {
    expect(chapterLines(guide())).toEqual(['Chapter One: Mara leaves the farm.', 'She reaches the city.']);
  });

  it('cuts each summary short when all of them are too long together', () => {
    const long = 'x'.repeat(500);
    const lines = chapterLines(
      guide({
        summaries: [
          { through: { s: 2, end: true }, text: long },
          { through: { s: 2, end: true }, text: long },
        ],
      }),
      200,
    );
    expect(lines.every((line) => line.length <= 103)).toBe(true);
    expect(lines[0]!.endsWith('...')).toBe(true);
  });
});

describe('storyRecapUser', () => {
  it('lists the book, the chapter summaries and the main characters', () => {
    const text = storyRecapUser({
      title: 'The Long Road',
      seriesName: 'Roads',
      seriesIndex: '2',
      guide: guide({ entities: [entity('mara', 'character', ['A farm girl'], ['Mara reached the city and joined the guard.'])] }),
    });
    expect(text).toContain('Book: The Long Road');
    expect(text).toContain('Series: Roads, book 2');
    expect(text).toContain('Chapter One: Mara leaves the farm.');
    expect(text).toContain('- mara: Mara reached the city and joined the guard.');
  });
});

describe('canRecap', () => {
  it('needs at least one chapter summary with text', () => {
    expect(canRecap(guide())).toBe(true);
    expect(canRecap({ summaries: [{ through: { s: 1, end: true }, text: '  ' }] })).toBe(false);
    expect(canRecap({})).toBe(false);
  });
});

describe('cleanRecap', () => {
  it('drops headings and bold markers and squeezes blank lines', () => {
    expect(cleanRecap('## Recap\r\n**Mara** left.\n\n\n\n* one\n- two  ')).toBe('Recap\nMara left.\n\n- one\n- two');
  });
});
