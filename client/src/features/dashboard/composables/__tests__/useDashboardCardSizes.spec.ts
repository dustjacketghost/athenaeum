import { describe, expect, it } from 'vitest'

import { normalizeCardSizes, sameCardSizes, spanIn } from '../useDashboardCardSizes'

describe('normalizeCardSizes', () => {
  it('keeps known cards with whole sizes, inside the limits', () => {
    expect(normalizeCardSizes({ 'reading-streak': 2, 'currently-reading': 5, 'reading-goal': 1, 'your-week': 40 })).toEqual({
      'reading-streak': 2,
      'currently-reading': 5,
      'reading-goal': 2,
      'your-week': 18,
    })
  })

  it('drops standard sizes, unknown cards and anything that is not a size', () => {
    expect(normalizeCardSizes({ 'reading-streak': 3, 'not-a-card': 2, 'your-week': 2.5, 'your-series': '4' })).toEqual({})
    expect(normalizeCardSizes(null)).toEqual({})
    expect(normalizeCardSizes([2])).toEqual({})
  })
})

describe('spanIn', () => {
  it('is standard for a card with no saved size', () => {
    expect(spanIn({ 'reading-streak': 2 }, 'reading-streak')).toBe(2)
    expect(spanIn({}, 'get-started')).toBe(3)
  })
})

describe('sameCardSizes', () => {
  it('ignores key order and standard sizes', () => {
    expect(sameCardSizes({ 'reading-streak': 2, 'your-week': 4 }, { 'your-week': 4, 'reading-streak': 2, 'reading-goal': 3 })).toBe(true)
    expect(sameCardSizes({ 'reading-streak': 2 }, { 'reading-streak': 4 })).toBe(false)
    expect(sameCardSizes({ 'reading-streak': 2 }, {})).toBe(false)
  })
})
