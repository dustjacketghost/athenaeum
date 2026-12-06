import { describe, expect, it } from 'vitest'

import { chapterSummaries, recapParts } from './story-recap-text'

describe('recapParts', () => {
  it('splits story paragraphs from where things stand', () => {
    const text =
      'Mara left the farm.\nShe met Tomas.\n\nThey reached the city.\n\nWhere things stand:\n- Mara is in the guard.\n- Tomas is missing\n  in the north.'
    expect(recapParts(text)).toEqual({
      paragraphs: ['Mara left the farm. She met Tomas.', 'They reached the city.'],
      standing: ['Mara is in the guard.', 'Tomas is missing in the north.'],
    })
  })

  it('keeps a recap with no closing list as paragraphs', () => {
    expect(recapParts('One.\n\nTwo.')).toEqual({ paragraphs: ['One.', 'Two.'], standing: [] })
  })
})

describe('chapterSummaries', () => {
  it('names chapters by their titles and drops empty summaries', () => {
    const guide = {
      sections: [
        { s: 1, title: 'Chapter One', chars: 1, h: 'a' },
        { s: 2, title: null, chars: 1, h: 'b' },
      ],
      summaries: [
        { through: { s: 1, end: true as const }, text: 'Mara leaves.' },
        { through: { s: 2, end: true as const }, text: ' ' },
        { through: { s: 2, end: true as const }, text: 'She arrives.' },
      ],
    }
    expect(chapterSummaries(guide)).toEqual([
      { key: '1-0', title: 'Chapter One', text: 'Mara leaves.' },
      { key: '2-2', title: null, text: 'She arrives.' },
    ])
  })

  it('has nothing for a guide built before summaries', () => {
    expect(chapterSummaries({ sections: [] })).toEqual([])
  })
})
