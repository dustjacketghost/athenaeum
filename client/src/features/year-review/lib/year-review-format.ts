import { YEAR_REVIEW_MIN_YEAR, YEAR_REVIEW_PERSONALITIES } from '@bookorbit/types'
import type { YearReviewMonth, YearReviewPersonalityCode, YearReviewResponse } from '@bookorbit/types'

import { formatDate, formatNumber } from '@/i18n/formatters'

/** In January the year just ended is the one worth looking back on. */
export function defaultReviewYear(now: Date = new Date()): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
}

/** The year from the route, or null when it is missing or out of range. */
export function parseReviewYear(value: unknown, now: Date = new Date()): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !/^\d{4}$/.test(raw)) return null
  const year = Number(raw)
  return year >= YEAR_REVIEW_MIN_YEAR && year <= now.getFullYear() ? year : null
}

export function canGoBack(year: number): boolean {
  return year > YEAR_REVIEW_MIN_YEAR
}

export function canGoForward(year: number, now: Date = new Date()): boolean {
  return year < now.getFullYear()
}

/** "45 min", "3 h 20 min", "112 h". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${formatNumber(minutes)} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours >= 10 || rest === 0) return `${formatNumber(Math.round(minutes / 60))} h`
  return `${formatNumber(hours)} h ${formatNumber(rest)} min`
}

export function hoursOf(seconds: number): number {
  return Math.round(seconds / 360) / 10
}

export interface MonthBar {
  month: number
  label: string
  seconds: number
  booksFinished: number
  /** Heights as a share of the busiest month, from 0 to 100. */
  readingPct: number
  listeningPct: number
}

export function monthBars(months: YearReviewMonth[]): MonthBar[] {
  const max = Math.max(0, ...months.map((m) => m.seconds))
  return months.map((m) => ({
    month: m.month,
    label: monthLabel(m.month, 'short'),
    seconds: m.seconds,
    booksFinished: m.booksFinished,
    readingPct: max > 0 ? (m.readingSeconds / max) * 100 : 0,
    listeningPct: max > 0 ? (m.listeningSeconds / max) * 100 : 0,
  }))
}

export function monthLabel(month: number, style: 'short' | 'long' = 'long'): string {
  return formatDate(new Date(2024, month - 1, 1), { month: style })
}

/** 0 is Sunday. */
export function weekdayLabel(weekday: number): string {
  return formatDate(new Date(2024, 0, 7 + weekday), { weekday: 'long' })
}

export function hourLabel(hour: number): string {
  return formatDate(new Date(2024, 0, 1, hour), { hour: 'numeric' })
}

/** A local day key ("2026-03-14") as a readable date. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return formatDate(new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1), { month: 'long', day: 'numeric' })
}

/** A code a newer server adds and this page does not know reads as a generic reader. */
export function personalityKey(code: string): YearReviewPersonalityCode | 'reader' {
  return (YEAR_REVIEW_PERSONALITIES as readonly string[]).includes(code) ? (code as YearReviewPersonalityCode) : 'reader'
}

export function isEmptyYear(review: YearReviewResponse): boolean {
  return review.totals.totalSeconds === 0 && review.totals.booksFinished === 0 && review.totals.highlights === 0
}

/** Percent change against last year, or null without a year to compare. */
export function changeFromLastYear(current: number, previous: number | undefined | null): number | null {
  if (previous == null || previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}
