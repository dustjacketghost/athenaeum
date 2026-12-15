import { describe, expect, it } from 'vitest'
import { MetadataProviderKey, type BookDockMetadata } from '@bookorbit/types'
import { formFromMetadata, hasInvalidSeriesIndex, metadataFromForm } from '../dock-editor-form'

const STORED: BookDockMetadata = {
  title: 'Dune',
  authors: ['Frank Herbert'],
  narrators: ['Scott Brick'],
  seriesName: 'Dune',
  seriesIndex: '1',
  publishedYear: 1965,
  durationSeconds: 75600,
  audibleId: 'B002V1OF70',
  externalProviderIds: { storygraph: 'abc' },
  comicMetadata: { issueNumber: '3', pencillers: ['Someone'] },
  chapters: [{ title: 'Opening', startMs: 0 }],
  communityRatings: [{ provider: MetadataProviderKey.GOODREADS, rating: 4.3, ratingCount: 100 }],
  coverUrl: 'https://example.test/cover.jpg',
  explicit: true,
  ageGroupId: 4,
  rating: 5,
  ratingUserId: 7,
  customMetadata: [{ fieldId: 3, value: 'Signed' }],
  lockedFields: ['title'],
}

describe('dock editor form', () => {
  it('round-trips every field, and keeps what the form does not show', () => {
    const form = formFromMetadata(STORED)
    const saved = metadataFromForm(form, STORED)

    expect(form.seriesMemberships).toEqual([{ seriesName: 'Dune', seriesIndex: '1', expectedBookCount: null }])
    expect(saved).toMatchObject({
      title: 'Dune',
      authors: ['Frank Herbert'],
      narrators: ['Scott Brick'],
      seriesName: 'Dune',
      seriesIndex: '1',
      seriesMemberships: [{ seriesName: 'Dune', seriesIndex: '1' }],
      publishedYear: 1965,
      durationSeconds: 75600,
      audibleId: 'B002V1OF70',
      externalProviderIds: { storygraph: 'abc' },
      comicMetadata: { issueNumber: '3', pencillers: ['Someone'] },
      chapters: [{ title: 'Opening', startMs: 0 }],
      coverUrl: 'https://example.test/cover.jpg',
      explicit: true,
      ageGroupId: 4,
      rating: 5,
      ratingUserId: 7,
      customMetadata: [{ fieldId: 3, value: 'Signed' }],
      lockedFields: ['title'],
    })
    expect(saved.communityRatings).toEqual(STORED.communityRatings)
    // The Book Dock has no series total; sending one would be refused.
    expect(saved.seriesMemberships?.[0]).not.toHaveProperty('expectedBookCount')
  })

  it('leaves out cleared fields and half-typed numbers rather than saving them', () => {
    const form = formFromMetadata(STORED)
    form.title = '  '
    form.authors = ['Frank Herbert', ' ', 'Frank Herbert']
    form.publishedYear = 19
    form.pageCount = 1.5
    form.rating = null
    form.customMetadata = { 3: '' }
    form.lockedFields = []

    const saved = JSON.parse(JSON.stringify(metadataFromForm(form, STORED))) as BookDockMetadata

    expect(saved.title).toBeUndefined()
    expect(saved.authors).toEqual(['Frank Herbert'])
    expect(saved.publishedYear).toBeUndefined()
    expect(saved.pageCount).toBeUndefined()
    expect(saved.rating).toBeUndefined()
    expect(saved.ratingUserId).toBeUndefined()
    expect(saved.customMetadata).toBeUndefined()
    expect(saved.lockedFields).toBeUndefined()
  })

  it('holds the save back while a series number cannot be stored', () => {
    const form = formFromMetadata(STORED)
    expect(hasInvalidSeriesIndex(form)).toBe(false)
    form.seriesMemberships[0]!.seriesIndex = 'one'
    expect(hasInvalidSeriesIndex(form)).toBe(true)
  })
})
