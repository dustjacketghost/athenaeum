import { describe, expect, it } from 'vitest'
import type { MetadataCandidate, SeriesBookItem } from '@bookorbit/types'

import { placeInSeries, seriesTargetOf } from '../lib/seriesOffer'

function book(title: string, seriesIndex: number | null, overrides: Partial<SeriesBookItem> = {}): SeriesBookItem {
  return {
    key: title,
    title,
    authors: [],
    seriesIndex,
    coverUrl: null,
    releasedOn: null,
    comingOn: null,
    comingSoon: false,
    status: 'missing',
    missingFormats: ['ebook'],
    ownedBookId: null,
    requestId: null,
    ...overrides,
  }
}

describe('placeInSeries', () => {
  it('trusts the list over the number the request came with', () => {
    const place = placeInSeries([book('One', 1), book('Two', 2), book('Three', 3)], { name: 'S', title: 'Two: A Novel', seriesIndex: 3 })
    expect(place).toMatchObject({ key: 'Two', position: 2, first: false })
    expect(place.earlier.map((entry) => entry.key)).toEqual(['One'])
  })

  it('does not guess between books that share the start of their title', () => {
    const books = [book('Saga: Dawn', 1), book('Saga: Dusk', 2)]
    expect(placeInSeries(books, { name: 'S', title: 'Saga: Dusk' }).position).toBe(2)
    expect(placeInSeries(books, { name: 'S', title: 'Saga' })).toMatchObject({ key: null, position: null, first: false, earlier: [] })
    expect(placeInSeries(books, { name: 'S', title: 'Saga', seriesIndex: 2 }).key).toBe('Saga: Dusk')
  })

  it('does not take a book with another subtitle for the requested one', () => {
    const place = placeInSeries([book('Saga: Dawn', 1)], { name: 'S', title: 'Saga: Dusk', seriesIndex: 2 })
    expect(place).toMatchObject({ key: null, position: 2, first: false })
    expect(place.earlier.map((entry) => entry.key)).toEqual(['Saga: Dawn'])
  })

  it('leaves out books already in the library in another format', () => {
    const books = [book('One', 1, { ownedBookId: 4 }), book('Two', 2)]
    expect(placeInSeries(books, { name: 'S', title: 'Two' }).earlier).toEqual([])
  })
})

describe('seriesTargetOf', () => {
  const candidate = (overrides: Partial<MetadataCandidate>) =>
    ({ provider: 'google', providerId: 'g', title: 'Two', ...overrides }) as MetadataCandidate

  it('reads the series from another site when the chosen record has none', () => {
    const chosen = candidate({ authors: ['Ann'] })
    const target = seriesTargetOf(chosen, [
      chosen,
      candidate({ provider: 'hardcover', providerId: 'two-slug', seriesName: ' The Saga ', seriesIndex: '2' }),
      candidate({ provider: 'audible', providerId: 'B0TWO' }),
    ])
    expect(target).toEqual({ name: 'The Saga', author: 'Ann', title: 'Two', seriesIndex: 2, hardcoverIds: ['two-slug'], audibleAsins: ['B0TWO'] })
  })

  it('is nothing for a book outside a series', () => {
    expect(seriesTargetOf(candidate({}), [])).toBeNull()
  })
})
