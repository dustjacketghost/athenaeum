import { describe, expect, it } from 'vitest'
import { BOOK_REQUEST_STATUSES } from '@bookorbit/types'

import { combinedStatusFilterOptions, combinedStatusFilterPatch, combinedStatusFilterValue, statusShowsTracking } from '../requestCombinedStatus'

describe('statusShowsTracking', () => {
  it('shows tracking for an approved request', () => {
    expect(statusShowsTracking('approved', false)).toBe(true)
    expect(statusShowsTracking('approved', true)).toBe(true)
  })

  it('shows tracking for a failure only while automatic downloads are off', () => {
    expect(statusShowsTracking('failed', false)).toBe(true)
    expect(statusShowsTracking('failed', true)).toBe(false)
  })

  it('keeps the workflow status for everything else', () => {
    for (const status of ['pending', 'available', 'rejected', 'cancelled', 'downloading', 'importing'] as const) {
      expect(statusShowsTracking(status, false)).toBe(false)
    }
  })
})

describe('combinedStatusFilterOptions', () => {
  it('lists tracking statuses first and never offers Approved', () => {
    const values = combinedStatusFilterOptions(BOOK_REQUEST_STATUSES, true).map((option) => option.value)
    expect(values.slice(0, 5)).toEqual([
      'tracking:format_not_available',
      'tracking:check_failed',
      'tracking:not_yet_released',
      'tracking:missing',
      'tracking:grabbed',
    ])
    expect(values).not.toContain('approved')
    expect(values).toContain('failed')
    expect(values).toContain('available')
  })

  it('leaves Failed out while automatic downloads are off', () => {
    const values = combinedStatusFilterOptions(BOOK_REQUEST_STATUSES, false).map((option) => option.value)
    expect(values).not.toContain('failed')
  })
})

describe('combined status filter value', () => {
  it('round-trips a tracking choice and a workflow choice', () => {
    expect(combinedStatusFilterPatch('tracking:missing')).toEqual({ status: '', tracking: 'missing' })
    expect(combinedStatusFilterPatch('available')).toEqual({ status: 'available', tracking: '' })
    expect(combinedStatusFilterPatch('')).toEqual({ status: '', tracking: '' })
    expect(combinedStatusFilterValue('', 'missing')).toBe('tracking:missing')
    expect(combinedStatusFilterValue('available', '')).toBe('available')
  })

  it('ignores a tracking value it does not know', () => {
    expect(combinedStatusFilterPatch('tracking:bogus')).toEqual({ status: '', tracking: '' })
    expect(combinedStatusFilterValue('', 'none')).toBe('')
  })
})
