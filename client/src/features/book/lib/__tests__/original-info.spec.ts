import { describe, expect, it } from 'vitest'
import { buildOriginalPatch, originalDetailRows } from '../original-info'

const format = {
  list: (values: string[]) => values.join(', '),
  series: (name: string, index: string) => `${name} #${index}`,
  language: (code: string) => code.toUpperCase(),
}

describe('buildOriginalPatch', () => {
  it('puts back only what the original had', () => {
    expect(
      buildOriginalPatch({
        title: 'Hollow Tide',
        subtitle: null,
        description: '',
        authors: ['Lena Marsh'],
        genres: [],
        tags: ['Coast'],
        abridged: false,
      }),
    ).toEqual({ title: 'Hollow Tide', authors: ['Lena Marsh'], tags: ['Coast'], abridged: false })
  })

  it('clears the other half of an identifier or date it puts back', () => {
    expect(buildOriginalPatch({ isbn13: '9780000000002', publishedYear: 2019 })).toEqual({
      isbn13: '9780000000002',
      isbn10: null,
      publishedYear: 2019,
      publishedDate: null,
    })
  })

  it('puts the series back as a whole list', () => {
    expect(buildOriginalPatch({ seriesName: 'The Saltings', seriesIndex: '2' })).toEqual({
      seriesMemberships: [{ seriesName: 'The Saltings', seriesIndex: '2' }],
    })
    expect(buildOriginalPatch({ seriesIndex: '2' })).toEqual({})
  })

  it('leaves the length, cover and dock-only details alone', () => {
    expect(buildOriginalPatch({ durationSeconds: 120, coverUrl: 'https://example.test/a.jpg', rating: 4, explicit: true })).toEqual({})
  })
})

describe('originalDetailRows', () => {
  it('lists the details that help tell which book it was', () => {
    expect(
      originalDetailRows(
        {
          title: 'Hollow Tide',
          authors: ['Lena Marsh', 'Imogen Pell'],
          narrators: [],
          seriesName: 'The Saltings',
          seriesIndex: '2',
          publishedYear: 2019,
          language: 'en',
        },
        format,
      ),
    ).toEqual([
      { field: 'title', value: 'Hollow Tide' },
      { field: 'authors', value: 'Lena Marsh, Imogen Pell' },
      { field: 'seriesName', value: 'The Saltings #2' },
      { field: 'publishedDate', value: '2019' },
      { field: 'language', value: 'EN' },
    ])
  })

  it('names every series', () => {
    const seriesMemberships = [{ seriesName: 'The Saltings', seriesIndex: '2' as const }, { seriesName: 'Coast Tales' }]
    expect(originalDetailRows({ seriesMemberships } as never, format)).toEqual([{ field: 'seriesName', value: 'The Saltings #2, Coast Tales' }])
  })
})
