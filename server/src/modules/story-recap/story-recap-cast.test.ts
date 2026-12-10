import type { StoryGuideEntity, StoryGuideTie } from '@bookorbit/types';
import { describe, expect, it } from 'vitest';

import { storyCast } from './story-recap-cast';

const end = (s: number) => ({ s, end: true as const });

function entity(key: string, extra: Partial<StoryGuideEntity> = {}): StoryGuideEntity {
  return { key, name: key.charAt(0).toUpperCase() + key.slice(1), kind: 'character', names: [], joins: [], lines: [], fixed: false, ...extra };
}

function tie(a: string, type: string, b: string, count = 1): StoryGuideTie {
  return { key: `${a}|${type}|${b}`, a, type, b, label: type.replace(/_/g, ' '), at: end(1), quotes: [], count, fixed: false };
}

describe('storyCast', () => {
  it('lists characters by how central they are, then groups, with the last note', () => {
    const cast = storyCast({
      entities: [
        entity('joel', {
          lines: [{ through: end(1), text: 'A firefighter' }],
          profiles: [{ through: end(5), text: "Riley's father, now in hospital" }],
        }),
        entity('riley'),
        entity('watch', { kind: 'group' }),
        entity('harbor', { kind: 'place' }),
      ],
      ties: [tie('joel', 'parent_of', 'riley', 3), tie('riley', 'member_of', 'watch')],
    });

    expect(cast.map((member) => member.name)).toEqual(['Joel', 'Riley', 'Watch']);
    expect(cast[0]!.note).toBe("Riley's father, now in hospital");
    expect(cast[1]!.ties).toEqual([
      expect.objectContaining({ type: 'parent_of', outgoing: false, otherName: 'Joel', group: 'family' }),
      expect.objectContaining({ type: 'member_of', outgoing: true, otherName: 'Watch' }),
    ]);
  });

  it('folds joins into their entity and puts ties with central characters first', () => {
    const cast = storyCast({
      entities: [
        entity('mara', {
          names: [{ text: 'Mara Vell', at: { s: 1, o: 0, q: 'Mara Vell' } }],
          joins: [{ key: 'stranger', name: 'The Stranger', names: [], lines: [], at: end(3) }],
        }),
        entity('tomas'),
        entity('ilse'),
      ],
      ties: [tie('ilse', 'friend_of', 'stranger'), tie('mara', 'friend_of', 'tomas', 5), tie('tomas', 'sibling_of', 'ilse')],
    });

    const mara = cast.find((member) => member.name === 'Mara')!;
    expect(mara.aliases).toEqual(['The Stranger', 'Mara Vell']);
    expect(mara.ties.map((t) => t.otherName)).toEqual(['Tomas', 'Ilse']);
  });

  it('counts a tie to an entity and to its join once, and keeps the latest note in a split chapter', () => {
    const cast = storyCast({
      entities: [
        entity('mara', {
          profiles: [{ through: { s: 4, end: true }, text: 'Latest' }],
          joins: [
            {
              key: 'stranger',
              name: 'The Stranger',
              names: [],
              lines: [],
              profiles: [{ through: { s: 4, o: 10, q: 'x' }, text: 'Earlier' }],
              at: end(3),
            },
          ],
        }),
        entity('tomas'),
      ],
      ties: [tie('tomas', 'friend_of', 'mara'), tie('tomas', 'friend_of', 'stranger')],
    });

    const mara = cast.find((member) => member.name === 'Mara')!;
    expect(mara.note).toBe('Latest');
    expect(mara.ties).toHaveLength(1);
  });
});
