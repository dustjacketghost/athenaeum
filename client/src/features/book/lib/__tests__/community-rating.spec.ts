import { afterEach, describe, expect, it } from 'vitest'

import { formatCommunityRatingValue, formatCommunityScore } from '../community-rating'
import { currentRatingScale } from '../rating-scale'

afterEach(() => {
  currentRatingScale.value = 'five'
})

describe('formatCommunityRatingValue', () => {
  it('shows a real average with its count', () => {
    expect(formatCommunityRatingValue(4.2, 10)).toBe('4.2 / 5 (10 ratings)')
  })

  it("follows the reader's ten-point scale", () => {
    currentRatingScale.value = 'ten'
    expect(formatCommunityRatingValue(4.2, 10)).toBe('8.4 / 10 (10 ratings)')
    expect(formatCommunityRatingValue(3.87)).toBe('7.7 / 10')
    expect(formatCommunityScore(3.5)).toBe('7')
    expect(formatCommunityRatingValue(0, 0)).toBe('no ratings yet')
  })

  it('says no ratings yet instead of a 0 / 5 average', () => {
    expect(formatCommunityRatingValue(0, 0)).toBe('no ratings yet')
    expect(formatCommunityRatingValue(0, null)).toBe('no ratings yet')
  })
})
