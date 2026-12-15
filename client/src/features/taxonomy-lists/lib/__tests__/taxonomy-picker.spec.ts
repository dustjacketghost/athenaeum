import { describe, expect, it } from 'vitest'
import { groupChoices, groupTags, letterSections, matchesQuery } from '../taxonomy-picker'

describe('taxonomy picker helpers', () => {
  it('puts the starting groups first in their order, then others A to Z, then ungrouped tags', () => {
    const groups = groupTags(['Witches', 'Slow Burn', 'Cottagecore', 'Grief', 'Zines', 'Ghosts'], {
      Witches: 'Creatures & magic',
      Ghosts: 'Creatures & magic',
      'Slow Burn': 'Romance tropes',
      Grief: 'Themes',
      Zines: 'Crafts',
    })
    expect(groups).toEqual([
      { name: 'Romance tropes', tags: ['Slow Burn'] },
      { name: 'Creatures & magic', tags: ['Ghosts', 'Witches'] },
      { name: 'Themes', tags: ['Grief'] },
      { name: 'Crafts', tags: ['Zines'] },
      { name: null, tags: ['Cottagecore'] },
    ])
  })

  it('offers the starting groups and any added ones once each', () => {
    const choices = groupChoices({ Zines: 'Crafts', Witches: 'Creatures & magic' })
    expect(choices[0]).toBe('Romance tropes')
    expect(choices.at(-1)).toBe('Crafts')
    expect(choices.filter((name) => name === 'Creatures & magic')).toHaveLength(1)
  })

  it('matches searches ignoring case and extra spaces', () => {
    expect(matchesQuery('Found Family', '  found   fam ')).toBe(true)
    expect(matchesQuery('Found Family', 'witch')).toBe(false)
    expect(matchesQuery('Anything', '')).toBe(true)
  })

  it('splits words into letter sections for the drawer', () => {
    expect(letterSections(['witches', 'Absurdist', '19th Century', 'Abuse'])).toEqual([
      { letter: '#', words: ['19th Century'] },
      { letter: 'A', words: ['Absurdist', 'Abuse'] },
      { letter: 'W', words: ['witches'] },
    ])
  })
})
