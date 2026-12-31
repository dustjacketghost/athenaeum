import { describe, expect, it } from 'vitest'
import type { NewReleaseItem } from '@bookorbit/types'
import { cardLines, seriesText } from '../lib/card-lines'
import { asReleaseSuggestion, releaseDays, releaseOf, releaseSiteLinks, withDetails } from '../lib/release-suggestion'

const release: NewReleaseItem = {
  id: 1,
  title: 'Next',
  authors: ['Jane Writer'],
  authorLinks: [{ name: 'Jane Writer', authorId: 7 }],
  seriesId: 9,
  providerIds: { audible: 'B0NEXT' },
  isbn13: '9780000000002',
  seriesName: 'The Saga',
  seriesIndex: 4.5,
  coverUrl: null,
  coverShape: 'square',
  ebookDate: '2027-03-09',
  audiobookDate: '2027-03-16',
  releaseDate: '2027-03-09',
  matchedFollows: [{ id: 2, kind: 'series', name: 'The Saga' }],
  state: null,
  workKey: 'next',
}
const t = (key: string) => key
const below = { mode: 'below-cover', primary: 'book-title', secondary: 'author' } as const

describe('lines under a Discover cover', () => {
  it('puts the series between the title and the author', () => {
    expect(cardLines(t, asReleaseSuggestion(release), below).map(({ kind, text }) => [kind, text])).toEqual([
      ['label', 'Next'],
      ['series', 'The Saga #4.5'],
      ['label', 'Jane Writer'],
    ])
  })

  it('moves the author up for a book outside a series, keeping the line count', () => {
    const lines = cardLines(t, asReleaseSuggestion({ ...release, seriesName: null, seriesIndex: null }), below)
    expect(lines.map(({ text }) => text)).toEqual(['Next', 'Jane Writer', ''])
  })

  it('adds no second series line when Appearance shows one, and nothing when labels are off', () => {
    const item = asReleaseSuggestion(release)
    expect(cardLines(t, item, { ...below, secondary: 'series-title-position' })).toHaveLength(2)
    expect(cardLines(t, item, { ...below, primary: 'hidden', secondary: 'hidden' })).toEqual([])
    expect(cardLines(t, item, { ...below, mode: 'hover-overlay' })).toEqual([])
  })

  it('names a series without a number by itself', () => {
    expect(seriesText({ seriesName: 'The Saga', seriesIndex: null })).toBe('The Saga')
    expect(seriesText({ seriesName: 'The Saga', seriesIndex: 0 })).toBe('The Saga #0')
  })
})

describe('a new release as a Discover book', () => {
  it('keeps the release beside what the cards need', () => {
    const item = asReleaseSuggestion(release)
    expect(item).toMatchObject({ workKey: 'next', seriesIndex: '4.5', coverShape: 'square', links: [{ source: 'audible', id: 'B0NEXT' }] })
    expect(releaseOf(item)).toBe(release)
    expect(asReleaseSuggestion({ ...release, workKey: undefined, providerIds: {} })).toMatchObject({ workKey: 'release:1', links: [] })
  })

  it('shows the cover of the shape the reader chose when the book has one', () => {
    const both = { ...release, coverUrl: 'tall.jpg', coverShape: 'portrait', otherCoverUrl: 'square.jpg' } as const
    expect(asReleaseSuggestion(both)).toMatchObject({ coverUrl: 'tall.jpg', coverShape: 'portrait' })
    expect(asReleaseSuggestion(both, 'square')).toMatchObject({ coverUrl: 'square.jpg', coverShape: 'square' })
    expect(asReleaseSuggestion(both, 'portrait')).toMatchObject({ coverUrl: 'tall.jpg', coverShape: 'portrait' })
    expect(asReleaseSuggestion({ ...both, otherCoverUrl: null }, 'square')).toMatchObject({ coverUrl: 'tall.jpg', coverShape: 'portrait' })
  })

  it('takes the summary once it arrives, and stops waiting when it never does', () => {
    const waiting = { ...asReleaseSuggestion(release), loadingDetails: true }
    expect(withDetails(waiting, { description: '<p>Whole</p>', narrators: ['Sam'], durationSeconds: 60 })).toMatchObject({
      loadingDetails: false,
      description: '<p>Whole</p>',
      narrators: ['Sam'],
      durationSeconds: 60,
    })
    expect(withDetails(waiting, null).loadingDetails).toBe(false)
  })

  it('gives each release day once, soonest first', () => {
    expect(releaseDays(release)).toEqual([
      { day: '2027-03-09', ebook: true, audiobook: false },
      { day: '2027-03-16', ebook: false, audiobook: true },
    ])
    expect(releaseDays({ ebookDate: '2027-03-09', audiobookDate: '2027-03-09' })).toEqual([{ day: '2027-03-09', ebook: true, audiobook: true }])
    expect(releaseDays({ ebookDate: null, audiobookDate: null })).toEqual([])
  })

  it('links Goodreads by ISBN beside the sites that listed the book', () => {
    expect(releaseSiteLinks(release).map(({ key }) => key)).toEqual(['audible', 'goodreads'])
    expect(releaseSiteLinks({ providerIds: {}, isbn13: null })).toEqual([])
  })
})
