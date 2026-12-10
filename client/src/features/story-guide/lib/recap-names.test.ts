import type { StoryCastMember, StoryCastTie } from '@bookorbit/types'
import { describe, expect, it } from 'vitest'

import { mergeCasts, recapSegments } from './recap-names'

function tie(type: string, otherName: string, outgoing = true): StoryCastTie {
  return { type, outgoing, symmetric: false, group: null, label: type, otherName }
}

function member(name: string, extra: Partial<StoryCastMember> = {}): StoryCastMember {
  return { name, kind: 'character', aliases: [], note: null, ties: [], ...extra }
}

describe('mergeCasts', () => {
  it('keeps one person per name, the newest note, and the book each tie was first found in', () => {
    const people = mergeCasts([
      { seriesIndex: '1', cast: [member('Oren Hale', { aliases: ['Oren'], note: 'A captain', ties: [tie('parent_of', 'Wren')] })] },
      { seriesIndex: '2', cast: [member('Oren', { note: 'A traitor', ties: [tie('parent_of', 'Wren'), tie('enemy_of', 'Mara')] })] },
    ])

    expect(people).toHaveLength(1)
    expect(people[0]).toMatchObject({ name: 'Oren Hale', note: 'A traitor', bookNumber: '2', aliases: ['Oren'] })
    expect(people[0]!.ties.map((t) => [t.type, t.bookNumber])).toEqual([
      ['parent_of', '1'],
      ['enemy_of', '2'],
    ])
  })

  it('keeps a note with its own book and counts a tie once across merged names', () => {
    const people = mergeCasts([
      { seriesIndex: '1', cast: [member('Oren', { note: 'A captain', ties: [tie('parent_of', 'Wren')] }), member('Wren')] },
      { seriesIndex: '2', cast: [member('Oren', { ties: [tie('parent_of', 'Wren Hale')] }), member('Wren Hale', { aliases: ['Wren'] })] },
    ])

    const oren = people.find((person) => person.name === 'Oren')!
    expect(oren).toMatchObject({ note: 'A captain', bookNumber: '1' })
    expect(oren.ties.map((t) => [t.otherName, t.bookNumber])).toEqual([['Wren', '1']])
  })

  it('keeps ties to two people who share a name apart', () => {
    const people = mergeCasts([
      {
        seriesIndex: '1',
        cast: [
          member('Oren', { ties: [tie('parent_of', 'Wren Hale'), tie('parent_of', 'Wren')] }),
          member('Wren Hale', { aliases: ['Wren'] }),
          member('Wren', { kind: 'character' }),
        ],
      },
    ])

    const oren = people.find((person) => person.name === 'Oren')!
    expect(oren.ties.map((t) => t.otherName)).toEqual(['Wren Hale', 'Wren'])
  })

  it('leaves out book numbers for a single book', () => {
    const people = mergeCasts([{ seriesIndex: '3', cast: [member('Mara', { ties: [tie('friend_of', 'Tomas')] })] }])
    expect(people[0]!.ties[0]!.bookNumber).toBeNull()
  })
})

describe('recapSegments', () => {
  const people = mergeCasts([
    { seriesIndex: '1', cast: [member('Oren Hale', { aliases: ['Oren', 'Al'] }), member('Mara'), member('Wren', { aliases: ['Oren'] })] },
  ])

  it('finds whole names, longest first, and possessives', () => {
    const segments = recapSegments("Mara's captain Oren Hale fled. Maraton stayed.", people)
    expect(segments.filter((s) => s.person).map((s) => s.text)).toEqual(['Mara', 'Oren Hale'])
    expect(segments.map((s) => s.text).join('')).toBe("Mara's captain Oren Hale fled. Maraton stayed.")
  })

  it('leaves a name two people share, and very short names, plain', () => {
    const segments = recapSegments('Oren and Al left.', people)
    expect(segments.every((s) => s.person === null)).toBe(true)
  })
})
