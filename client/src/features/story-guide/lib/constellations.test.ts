import { describe, expect, it } from 'vitest'
import type { StoryGuideEntity, StoryGuidePayloadV1, StoryGuideTie } from '@bookorbit/types'

import { chapterOptions, constellationAt, constellationMap, matchesName } from './constellations'

const at = (s: number, q = 'x') => ({ s, o: 0, q })
const through = (s: number, text: string) => ({ through: { s, end: true as const }, text })

function entity(key: string, name: string, kind: StoryGuideEntity['kind'], s: number, extra: Partial<StoryGuideEntity> = {}): StoryGuideEntity {
  return { key, name, kind, names: [{ text: name, at: at(s) }], joins: [], lines: [], fixed: false, ...extra }
}

function tie(a: string, type: string, b: string, s: number, count = 1): StoryGuideTie {
  return { key: `${a}|${type}|${b}`, a, type, b, label: type.replace(/_/g, ' '), at: at(s), quotes: [at(s)], count, fixed: false }
}

type Guide = Pick<StoryGuidePayloadV1, 'sections' | 'entities' | 'ties' | 'summaries'>

const guide: Guide = {
  sections: [
    { s: 0, title: null, chars: 10, h: 'a' },
    { s: 1, title: 'Chapter 1', chars: 10, h: 'b' },
    { s: 2, title: 'Chapter 2', chars: 10, h: 'c' },
    { s: 3, title: 'Chapter 3', chars: 10, h: 'd' },
  ],
  entities: [
    entity('mara', 'Mara Vell', 'character', 1, {
      lines: [through(1, 'A farm girl'), through(3, 'Keeper of Corrin')],
      profiles: [through(1, 'Mara left home.'), through(3, 'Mara held the light.')],
    }),
    entity('ilse', 'Ilse Dunmore', 'character', 1, {
      names: [
        { text: 'the old keeper', at: at(1) },
        { text: 'Ilse Dunmore', at: at(2) },
      ],
    }),
    entity('tomas', 'Tomas Reed', 'character', 2, {
      joins: [
        {
          key: 'ferryman',
          name: 'the Ferryman',
          names: [{ text: 'the Ferryman', at: at(1) }],
          lines: [through(1, 'A stranger on the bay')],
          at: at(3),
        },
      ],
    }),
    entity('corrin', 'Corrin', 'place', 1),
  ],
  ties: [tie('ilse', 'teaches', 'mara', 1, 3), tie('mara', 'friend_of', 'tomas', 2, 2), tie('mara', 'lives_at', 'corrin', 3)],
  summaries: [through(1, 'Mara arrives.'), through(2, 'She meets Tomas.'), through(3, 'Ilse is lost.')],
}

describe('chapterOptions', () => {
  it('offers titled sections and numbers them', () => {
    expect(chapterOptions(guide)).toEqual([
      { s: 1, title: 'Chapter 1', number: 1 },
      { s: 2, title: 'Chapter 2', number: 2 },
      { s: 3, title: 'Chapter 3', number: 3 },
    ])
  })
})

describe('constellationAt', () => {
  it('shows only what the reader has met after chapter 1', () => {
    const view = constellationAt(guide, 1)
    expect(view.characters.map((c) => c.name).sort()).toEqual(['Mara Vell', 'the Ferryman', 'the old keeper'])
    const mara = view.characters.find((c) => c.key === 'mara')!
    expect(mara.note).toBe('Mara left home.')
    expect(mara.lines).toEqual(['A farm girl'])
    expect(mara.connections.map((c) => [c.type, c.otherName, c.outgoing])).toEqual([['teaches', 'the old keeper', false]])
    expect(view.others).toEqual([{ kind: 'place', entities: [expect.objectContaining({ name: 'Corrin', connections: [] })] }])
    expect(view.chapters.map((c) => c.text)).toEqual(['Mara arrives.'])
  })

  it('reveals a real name once the reader reaches it, keeping the earlier one as another name', () => {
    const ilse = constellationAt(guide, 2).characters.find((c) => c.key === 'ilse')!
    expect(ilse.name).toBe('Ilse Dunmore')
    expect(ilse.aliases).toEqual(['the old keeper'])
  })

  it('keeps a disguise separate until the book merges it', () => {
    const before = constellationAt(guide, 2).characters.map((c) => c.key)
    expect(before).toContain('ferryman')
    const after = constellationAt(guide, 3).characters
    expect(after.map((c) => c.key)).not.toContain('ferryman')
    expect(after.find((c) => c.key === 'tomas')!.aliases).toEqual(['the Ferryman'])
  })

  it('shows everything for the whole book and puts the most connected first', () => {
    const view = constellationAt(guide, 'all')
    expect(view.characters[0]!.key).toBe('mara')
    expect(view.chapters).toHaveLength(3)
    expect(view.characters[0]!.connections.map((c) => c.group)).toEqual(['friends-and-enemies', 'work-and-study', 'lives-at'])
  })
})

describe('matchesName', () => {
  it('finds a character by any name they go by, ignoring case and accents', () => {
    expect(matchesName({ name: 'Ilse Dunmore', aliases: ['the old keeper'] }, 'OLD')).toBe(true)
    expect(matchesName({ name: 'Zoë', aliases: [] }, 'zoe')).toBe(true)
    expect(matchesName({ name: 'Mara', aliases: [] }, 'tom')).toBe(false)
  })
})

describe('constellationMap', () => {
  it('places connected characters inside the frame, once per pair', () => {
    const { nodes, edges } = constellationMap(constellationAt(guide, 'all').characters)
    expect(nodes.map((n) => n.key).sort()).toEqual(['ilse', 'mara', 'tomas'])
    expect(edges).toHaveLength(2)
    for (const node of nodes) {
      expect(node.x).toBeGreaterThanOrEqual(60)
      expect(node.x).toBeLessThanOrEqual(580)
      expect(node.y).toBeGreaterThanOrEqual(30)
      expect(node.y).toBeLessThanOrEqual(390)
    }
    expect(constellationMap(constellationAt(guide, 'all').characters)).toEqual({ nodes, edges })
  })
})

describe('connectionText', async () => {
  const { connectionText } = await import('./constellation-copy')

  it('reads a one-way tie from each side', () => {
    expect(connectionText({ type: 'teaches', outgoing: true, symmetric: false, label: 'teaches', otherName: 'Mara' })).toBe('Teaches Mara')
    expect(connectionText({ type: 'teaches', outgoing: false, symmetric: false, label: 'teaches', otherName: 'Ilse' })).toBe('Taught by Ilse')
  })

  it('reads a two-way tie the same from both sides, and an unknown type by its label', () => {
    expect(connectionText({ type: 'friend_of', outgoing: false, symmetric: true, label: 'friend of', otherName: 'Tomas' })).toBe('Friend of Tomas')
    expect(connectionText({ type: 'sworn_to', outgoing: true, symmetric: false, label: 'sworn to', otherName: 'the Crown' })).toBe(
      'Sworn to the Crown',
    )
    expect(connectionText({ type: 'sworn_to', outgoing: false, symmetric: false, label: 'sworn to', otherName: 'Oren' })).toBe('Oren: sworn to')
  })
})
