import { describe, expect, it } from 'vitest'

import {
  canGoBack,
  canGoForward,
  changeFromLastYear,
  defaultReviewYear,
  formatDuration,
  hoursOf,
  monthBars,
  parseReviewYear,
  personalityKey,
} from '../lib/year-review-format'

const now = new Date(2026, 11, 10)

describe('year review format', () => {
  it('opens last year in January and this year otherwise', () => {
    expect(defaultReviewYear(new Date(2027, 0, 5))).toBe(2026)
    expect(defaultReviewYear(now)).toBe(2026)
  })

  it('reads the year from the route only when it is in range', () => {
    expect(parseReviewYear('2025', now)).toBe(2025)
    expect(parseReviewYear(['2024'], now)).toBe(2024)
    expect(parseReviewYear('2027', now)).toBeNull()
    expect(parseReviewYear('1999', now)).toBeNull()
    expect(parseReviewYear('abc', now)).toBeNull()
    expect(parseReviewYear(undefined, now)).toBeNull()
  })

  it('stops the year arrows at the first year and this year', () => {
    expect(canGoBack(2000)).toBe(false)
    expect(canGoBack(2026)).toBe(true)
    expect(canGoForward(2026, now)).toBe(false)
    expect(canGoForward(2025, now)).toBe(true)
  })

  it('formats durations in minutes and hours', () => {
    expect(formatDuration(45 * 60)).toBe('45 min')
    expect(formatDuration(3 * 3600 + 20 * 60)).toBe('3 h 20 min')
    expect(formatDuration(2 * 3600)).toBe('2 h')
    expect(formatDuration(112.4 * 3600)).toBe('112 h')
    expect(hoursOf(5400)).toBe(1.5)
  })

  it('scales month bars to the busiest month', () => {
    const bars = monthBars([
      { month: 1, seconds: 3600, readingSeconds: 1800, listeningSeconds: 1800, booksFinished: 1 },
      { month: 2, seconds: 7200, readingSeconds: 7200, listeningSeconds: 0, booksFinished: 0 },
    ])
    expect(bars[0]).toMatchObject({ readingPct: 25, listeningPct: 25, booksFinished: 1 })
    expect(bars[1]).toMatchObject({ readingPct: 100, listeningPct: 0 })
    expect(monthBars([{ month: 1, seconds: 0, readingSeconds: 0, listeningSeconds: 0, booksFinished: 0 }])[0].readingPct).toBe(0)
  })

  it('names unknown personalities as a generic reader', () => {
    expect(personalityKey('listener')).toBe('listener')
    expect(personalityKey('time-traveler')).toBe('reader')
  })

  it('compares with last year only when there is one', () => {
    expect(changeFromLastYear(15, 10)).toBe(50)
    expect(changeFromLastYear(5, 10)).toBe(-50)
    expect(changeFromLastYear(5, null)).toBeNull()
    expect(changeFromLastYear(5, 0)).toBeNull()
  })
})
