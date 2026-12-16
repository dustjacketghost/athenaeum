import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { DEFAULT_METADATA_SCORE_WEIGHTS, type BookDetail, type MetadataScoreWeights } from '@bookorbit/types'

import MetadataScoreBreakdown from './MetadataScoreBreakdown.vue'

const ONLY_RATING = Object.fromEntries(Object.keys(DEFAULT_METADATA_SCORE_WEIGHTS).map((field) => [field, 0])) as MetadataScoreWeights
ONLY_RATING.rating = 1

function makeBook(overrides: Partial<BookDetail>): BookDetail {
  return { files: [], communityRatings: [], rating: null, ...overrides } as unknown as BookDetail
}

function ratingRowFilled(book: BookDetail): boolean {
  const wrapper = mount(MetadataScoreBreakdown, { props: { book, weights: ONLY_RATING } })
  return wrapper.find('.text-green-500').exists()
}

describe('MetadataScoreBreakdown', () => {
  it('ticks Community rating only for a rating from a book site, not a reader rating', () => {
    expect(ratingRowFilled(makeBook({ rating: 5 }))).toBe(false)
    expect(
      ratingRowFilled(makeBook({ communityRatings: [{ provider: 'goodreads', rating: 4.2, ratingCount: 10 }] as BookDetail['communityRatings'] })),
    ).toBe(true)
  })

  it('leaves Community rating out when book sites list the book but nobody has rated it yet', () => {
    const rows = (communityRatings: { provider: string; rating: number; ratingCount: number | null }[]) =>
      mount(MetadataScoreBreakdown, {
        props: { book: makeBook({ communityRatings } as unknown as Partial<BookDetail>), weights: ONLY_RATING },
      }).findAll('.text-sm').length

    expect(rows([{ provider: 'goodreads', rating: 0, ratingCount: 0 }])).toBe(0)
    expect(rows([])).toBe(1)
    expect(
      rows([
        { provider: 'goodreads', rating: 0, ratingCount: 0 },
        { provider: 'hardcover', rating: 4.1, ratingCount: 12 },
      ]),
    ).toBe(1)
  })

  it('leaves Page count out for an audiobook with no ebook file', () => {
    const weights = { ...ONLY_RATING, rating: 0, pageCount: 2 }
    const rows = (files: { format: string; role: string }[]) =>
      mount(MetadataScoreBreakdown, { props: { book: makeBook({ files } as Partial<BookDetail>), weights } }).findAll('.text-sm').length

    expect(rows([{ format: 'm4b', role: 'primary' }])).toBe(0)
    expect(
      rows([
        { format: 'mp3', role: 'content' },
        { format: 'pdf', role: 'supplement' },
      ]),
    ).toBe(0)
    expect(
      rows([
        { format: 'm4b', role: 'primary' },
        { format: 'epub', role: 'content' },
      ]),
    ).toBe(1)
    expect(rows([{ format: 'epub', role: 'primary' }])).toBe(1)
    expect(rows([])).toBe(1)
  })

  it('shows Narrators only for a book with an audiobook file, ticked once one is set', () => {
    const weights = { ...ONLY_RATING, rating: 0, narrators: 5 }
    const mountWith = (files: { format: string; role: string }[], narrators: { id: number; name: string }[]) =>
      mount(MetadataScoreBreakdown, {
        props: { book: makeBook({ files, audioMetadata: { narrators } } as unknown as Partial<BookDetail>), weights },
      })

    expect(mountWith([{ format: 'epub', role: 'content' }], []).findAll('.text-sm').length).toBe(0)
    expect(
      mountWith([{ format: 'm4b', role: 'content' }], [])
        .find('.text-green-500')
        .exists(),
    ).toBe(false)
    expect(
      mountWith([{ format: 'm4b', role: 'content' }], [{ id: 1, name: 'Ray Porter' }])
        .find('.text-green-500')
        .exists(),
    ).toBe(true)
  })

  it('ticks Age group once the book has one', () => {
    const weights = { ...ONLY_RATING, rating: 0, ageGroup: 5 }
    const filled = (ageGroupId: number | null) =>
      mount(MetadataScoreBreakdown, { props: { book: makeBook({ ageGroupId }), weights } })
        .find('.text-green-500')
        .exists()

    expect(filled(null)).toBe(false)
    expect(filled(2)).toBe(true)
  })
})
