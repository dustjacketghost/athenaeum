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
})
