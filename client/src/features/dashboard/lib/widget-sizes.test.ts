import { describe, expect, it } from 'vitest'

import { DASHBOARD_WIDGET_TYPES } from './widget-lineup'
import { normalizeCardSizes, sameCardSizes, sizeIn, WIDGET_SIZES } from './widget-sizes'

describe('WIDGET_SIZES', () => {
  it('offers the standard size to every card', () => {
    for (const type of [...DASHBOARD_WIDGET_TYPES, 'get-started' as const]) expect(WIDGET_SIZES[type]).toContain('card')
  })
})

describe('normalizeCardSizes', () => {
  it('keeps only sizes each card is drawn for', () => {
    expect(
      normalizeCardSizes({ 'reading-streak': 'slim', 'currently-reading': 'tall', 'time-to-read': 'wide', 'your-week': 'huge', 'your-series': 2 }),
    ).toEqual({ 'reading-streak': 'slim', 'currently-reading': 'tall' })
  })

  it('drops standard sizes, unknown cards and anything that is not a map', () => {
    expect(normalizeCardSizes({ 'reading-streak': 'card', 'not-a-card': 'slim' })).toEqual({})
    expect(normalizeCardSizes(null)).toEqual({})
    expect(normalizeCardSizes(['slim'])).toEqual({})
  })

  it('ignores keys every object inherits', () => {
    expect(normalizeCardSizes(JSON.parse('{"constructor":"slim","toString":"wide","__proto__":"slim","reading-streak":"slim"}'))).toEqual({
      'reading-streak': 'slim',
    })
  })
})

describe('sizeIn', () => {
  it('is standard for a card with no saved size or one it is not drawn for', () => {
    expect(sizeIn({ 'reading-streak': 'narrow' }, 'reading-streak')).toBe('narrow')
    expect(sizeIn({}, 'get-started')).toBe('card')
    expect(sizeIn({ 'time-to-read': 'tall' }, 'time-to-read')).toBe('card')
  })
})

describe('sameCardSizes', () => {
  it('ignores key order and standard sizes', () => {
    expect(
      sameCardSizes({ 'reading-streak': 'slim', 'your-week': 'wide' }, { 'your-week': 'wide', 'reading-streak': 'slim', 'reading-goal': 'card' }),
    ).toBe(true)
    expect(sameCardSizes({ 'reading-streak': 'slim' }, { 'reading-streak': 'wide' })).toBe(false)
    expect(sameCardSizes({ 'reading-streak': 'slim' }, {})).toBe(false)
  })
})
