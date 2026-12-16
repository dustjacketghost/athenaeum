import { describe, expect, it } from 'vitest'

import { formatCommunityRatingValue } from '../community-rating'

describe('formatCommunityRatingValue', () => {
  it('shows a real average with its count', () => {
    expect(formatCommunityRatingValue(4.2, 10)).toBe('4.2 / 5 (10 ratings)')
  })

  it('says no ratings yet instead of a 0 / 5 average', () => {
    expect(formatCommunityRatingValue(0, 0)).toBe('no ratings yet')
    expect(formatCommunityRatingValue(0, null)).toBe('no ratings yet')
  })
})
