import { describe, expect, it } from 'vitest'
import type { NewReleaseItem } from '@bookorbit/types'

import { groupByDay, parseReleaseDate } from '../composables/useNewReleases'

function item(id: number, releaseDate: string): NewReleaseItem {
  return {
    id,
    title: `Book ${id}`,
    authors: ['Jane Writer'],
    authorLinks: [{ name: 'Jane Writer', authorId: null }],
    seriesId: null,
    providerIds: {},
    isbn13: null,
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    ebookDate: releaseDate,
    audiobookDate: null,
    releaseDate,
    matchedFollows: [{ id: 1, kind: 'author', name: 'Jane Writer' }],
    state: null,
  }
}

describe('new releases grouping', () => {
  it('reads a release date as a local day', () => {
    const date = parseReleaseDate('2027-03-09')
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2027, 2, 9])
  })

  it('groups a sorted list by release day, soonest first', () => {
    const groups = groupByDay([item(1, '2027-03-09'), item(2, '2027-03-09'), item(3, '2027-03-30')])
    expect(groups.map((group) => [group.day, group.items.map((entry) => entry.id)])).toEqual([
      ['2027-03-09', [1, 2]],
      ['2027-03-30', [3]],
    ])
  })
})
