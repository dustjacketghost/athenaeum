import { describe, expect, it } from 'vitest'
import type { BookRequestItem, BookRequestReleaseCheckSite } from '@bookorbit/types'

import { releaseCheckLine, releaseCheckOutcome } from '../releaseCheck'

const t = (key: string, params: Record<string, unknown>) => `${key} ${JSON.stringify(params)}`
const day = (value: string) => `day ${value}`

function withSites(sites: BookRequestReleaseCheckSite[] | null): BookRequestItem {
  return { releaseCheck: sites && { checkedAt: '2026-12-29T12:00:00Z', sites } } as BookRequestItem
}

const found: BookRequestReleaseCheckSite = { provider: 'itunes', label: 'Apple Books', result: 'found', date: '2026-05-05' }
const missing: BookRequestReleaseCheckSite = { provider: 'google', label: 'Google Books', result: 'not_found' }
const refused: BookRequestReleaseCheckSite = {
  provider: 'amazon',
  label: 'Amazon',
  result: 'failed',
  outcome: 'failed',
  problem: { reason: 'refused', httpStatus: 503 },
}

describe('release check wording', () => {
  it('gives the date, the absence, or the reason a site could not be asked', () => {
    expect(releaseCheckLine(t, found, day)).toBe('bookRequests.releaseCheck.found {"provider":"Apple Books","date":"day 2026-05-05"}')
    expect(releaseCheckLine(t, missing, day)).toContain('bookRequests.releaseCheck.notFound')
    expect(releaseCheckLine(t, refused, day)).toBe('bookRequests.releaseCheck.refusedStatus {"provider":"Amazon","status":503}')
  })

  it('names a silent site by how it stopped', () => {
    const silent = { ...refused, problem: undefined }
    expect(releaseCheckLine(t, { ...silent, outcome: 'timeout' }, day)).toContain('releaseCheck.timedOut')
    expect(releaseCheckLine(t, { ...silent, problem: { reason: 'unreachable' } }, day)).toContain('releaseCheck.unreachable')
  })

  it('counts a check as failed when any site could not be asked, unless a date was found', () => {
    expect(releaseCheckOutcome(withSites([refused, found]))).toBe('found')
    expect(releaseCheckOutcome(withSites([missing, refused]))).toBe('failed')
    expect(releaseCheckOutcome(withSites([missing]))).toBe('none')
    expect(releaseCheckOutcome(withSites([]))).toBe('failed')
    expect(releaseCheckOutcome(withSites(null))).toBe('failed')
  })
})
