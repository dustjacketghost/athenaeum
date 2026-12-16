import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_METADATA_SCORE_WEIGHTS, type BookDetail, type MetadataScoreWeights } from '@bookorbit/types'

import MetadataScoreBreakdown from './MetadataScoreBreakdown.vue'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<unknown>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

const ONLY_RATING = Object.fromEntries(Object.keys(DEFAULT_METADATA_SCORE_WEIGHTS).map((field) => [field, 0])) as MetadataScoreWeights
ONLY_RATING.rating = 1

function makeBook(overrides: Partial<BookDetail>): BookDetail {
  return { files: [], communityRatings: [], rating: null, ...overrides } as unknown as BookDetail
}

function ratingRowFilled(book: BookDetail): boolean {
  const wrapper = mount(MetadataScoreBreakdown, { props: { book, weights: ONLY_RATING } })
  return wrapper.find('.text-green-500').exists()
}

/** Row states in order: counted rows are filled or missing, rows that don't apply to the book are skipped. */
function states(wrapper: ReturnType<typeof mount>): string[] {
  return wrapper.findAll('[data-state]').map((row) => row.attributes('data-state')!)
}

describe('MetadataScoreBreakdown', () => {
  it('ticks Community rating only for a rating from a book site, not a reader rating', () => {
    expect(ratingRowFilled(makeBook({ rating: 5 }))).toBe(false)
    expect(
      ratingRowFilled(makeBook({ communityRatings: [{ provider: 'goodreads', rating: 4.2, ratingCount: 10 }] as BookDetail['communityRatings'] })),
    ).toBe(true)
  })

  it('leaves Community rating out when book sites list the book but nobody has rated it yet', () => {
    const rows = (communityRatings: { provider: string; rating: number; ratingCount: number | null }[]) =>
      states(
        mount(MetadataScoreBreakdown, {
          props: { book: makeBook({ communityRatings } as unknown as Partial<BookDetail>), weights: ONLY_RATING },
        }),
      )

    expect(rows([{ provider: 'goodreads', rating: 0, ratingCount: 0 }])).toEqual(['skipped'])
    expect(rows([])).toEqual(['missing'])
    expect(
      rows([
        { provider: 'goodreads', rating: 0, ratingCount: 0 },
        { provider: 'hardcover', rating: 4.1, ratingCount: 12 },
      ]),
    ).toEqual(['filled'])
  })

  it('leaves Page count out for an audiobook with no ebook file', () => {
    const weights = { ...ONLY_RATING, rating: 0, pageCount: 2 }
    const rows = (files: { format: string; role: string }[]) =>
      states(mount(MetadataScoreBreakdown, { props: { book: makeBook({ files } as Partial<BookDetail>), weights } }))

    expect(rows([{ format: 'm4b', role: 'primary' }])).toEqual(['skipped'])
    expect(
      rows([
        { format: 'mp3', role: 'content' },
        { format: 'pdf', role: 'supplement' },
      ]),
    ).toEqual(['skipped'])
    expect(
      rows([
        { format: 'm4b', role: 'primary' },
        { format: 'epub', role: 'content' },
      ]),
    ).toEqual(['missing'])
    expect(rows([{ format: 'epub', role: 'primary' }])).toEqual(['missing'])
    expect(rows([])).toEqual(['missing'])
  })

  it('shows Narrators only for a book with an audiobook file, ticked once one is set', () => {
    const weights = { ...ONLY_RATING, rating: 0, narrators: 5 }
    const mountWith = (files: { format: string; role: string }[], narrators: { id: number; name: string }[]) =>
      mount(MetadataScoreBreakdown, {
        props: { book: makeBook({ files, audioMetadata: { narrators } } as unknown as Partial<BookDetail>), weights },
      })

    expect(states(mountWith([{ format: 'epub', role: 'content' }], []))).toEqual(['skipped'])
    expect(
      mountWith([{ format: 'm4b', role: 'content' }], [])
        .find('.text-green-500')
        .exists(),
    ).toBe(false)
    expect(
      mountWith([{ format: 'm4b', role: 'content' }], [{ id: 1, name: 'Ray Porter' }])
        .find('.text-green-500')
        .exists(),
    ).toBe(true)
  })

  it('ticks Age group once the book has one', () => {
    const weights = { ...ONLY_RATING, rating: 0, ageGroup: 5 }
    const filled = (ageGroupId: number | null) =>
      mount(MetadataScoreBreakdown, { props: { book: makeBook({ ageGroupId }), weights } })
        .find('.text-green-500')
        .exists()

    expect(filled(null)).toBe(false)
    expect(filled(2)).toBe(true)
  })

  it('counts the series fields only for a book in a series, and the total only outside magazines', () => {
    const weights = { ...ONLY_RATING, rating: 0, seriesName: 1, seriesIndex: 1, seriesTotal: 1 }
    const rows = (book: Partial<BookDetail>) => states(mount(MetadataScoreBreakdown, { props: { book: makeBook(book), weights } }))
    const membership = (expectedBookCount: number | null, kind: 'books' | 'periodical' = 'books') =>
      [{ seriesId: 7, seriesName: 'Us Duet', seriesIndex: '2', displayOrder: 0, expectedBookCount, kind }] as BookDetail['seriesMemberships']

    expect(rows({ seriesName: null })).toEqual(['skipped', 'skipped', 'skipped'])
    expect(rows({ seriesId: 7, seriesName: 'Us Duet', seriesIndex: '2', seriesMemberships: membership(null) })).toEqual([
      'filled',
      'filled',
      'missing',
    ])
    expect(rows({ seriesId: 7, seriesName: 'Us Duet', seriesIndex: null, seriesMemberships: membership(2) })).toEqual(['filled', 'missing', 'filled'])
    expect(rows({ seriesId: 7, seriesName: 'Wired', seriesIndex: '5', seriesMemberships: membership(null, 'periodical') })).toEqual([
      'filled',
      'filled',
      'skipped',
    ])
    // The main series waits for a pick, so another series' total must not stand in for it, as on the server.
    expect(rows({ seriesId: null, seriesName: 'Us Duet', seriesIndex: '2', seriesMemberships: membership(2) })).toEqual([
      'filled',
      'filled',
      'missing',
    ])
  })

  it('lists a field that does not count for this book with the reason, and leaves it out of the missing count', () => {
    const wrapper = mount(MetadataScoreBreakdown, {
      props: {
        book: makeBook({ communityRatings: [{ provider: 'goodreads', rating: 0, ratingCount: 0 }] } as unknown as Partial<BookDetail>),
        weights: ONLY_RATING,
      },
    })

    expect(wrapper.text()).toContain('Community rating')
    expect(wrapper.text()).toContain('no ratings yet')
    expect(wrapper.text()).not.toContain('missing')
  })

  describe('out-of-date saved score', () => {
    const weights = { ...ONLY_RATING, rating: 1, title: 3 }
    const book = (metadataScore: number) =>
      makeBook({
        id: 12844,
        title: 'Graveyard Girls',
        metadataScore,
        communityRatings: [{ provider: 'goodreads', rating: 0, ratingCount: 0 }],
      } as unknown as Partial<BookDetail>)

    beforeEach(() => {
      apiMock.mockReset()
      apiMock.mockResolvedValue({ ok: true, json: async () => ({ metadataScore: 100 }) })
    })

    it('scores the book again when its rows add up to something else, and reports the new score', async () => {
      const wrapper = mount(MetadataScoreBreakdown, { props: { book: book(75), weights, canRescore: true } })
      await flushPromises()

      expect(apiMock).toHaveBeenCalledTimes(1)
      expect(apiMock).toHaveBeenCalledWith('/api/v1/books/12844/metadata-score', { method: 'POST' })
      expect(wrapper.emitted('rescored')).toEqual([[100]])
    })

    it('leaves the score alone when it already matches, or when the caller may not rescore', async () => {
      mount(MetadataScoreBreakdown, { props: { book: book(100), weights, canRescore: true } })
      mount(MetadataScoreBreakdown, { props: { book: book(75), weights } })
      await flushPromises()

      expect(apiMock).not.toHaveBeenCalled()
    })

    it('asks only once per opening even if the server keeps a different score', async () => {
      apiMock.mockResolvedValue({ ok: true, json: async () => ({ metadataScore: 75 }) })
      const wrapper = mount(MetadataScoreBreakdown, { props: { book: book(75), weights, canRescore: true } })
      await flushPromises()
      await wrapper.setProps({ weights: { ...weights, title: 4 } })
      await flushPromises()

      expect(apiMock).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('rescored')).toBeUndefined()
    })
  })
})
