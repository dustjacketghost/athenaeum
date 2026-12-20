import { describe, expect, it } from 'vitest'
import type { DashboardCardSize, ScrollerConfig } from '@bookorbit/types'

import { BENTO_ROW, layOutBento, packCards } from './bento'
import { cardItem, shelfItem, type DashboardCardType } from './board-order'
import { CARD_SHAPES } from './widget-sizes'

const shapes = (...sizes: DashboardCardSize[]) => sizes.map((size) => ({ ...CARD_SHAPES[size], grows: size === 'card' }))

describe('packCards', () => {
  it('lays standard cards three to a row on a six column grid', () => {
    const { places, rows } = packCards(shapes('card', 'card', 'card'), 6)
    expect(places.map(({ column, row }) => [column, row])).toEqual([
      [0, 0],
      [2, 0],
      [4, 0],
    ])
    expect(rows).toBe(2)
  })

  it('fills a hole a bigger card left with a smaller one that comes later', () => {
    const { places, rows } = packCards(shapes('wide', 'card', 'narrow', 'narrow', 'slim'), 6)
    expect(places).toEqual([
      { column: 0, row: 0, columns: 4, rows: 2 },
      { column: 4, row: 0, columns: 2, rows: 2 },
      { column: 0, row: 2, columns: 1, rows: 2 },
      { column: 1, row: 2, columns: 1, rows: 2 },
      { column: 2, row: 2, columns: 2, rows: 1 },
    ])
    expect(rows).toBe(4)
  })

  it('keeps a size the reader picked rather than stretching it', () => {
    expect(packCards(shapes('card', 'card', 'narrow'), 6).places[2]).toEqual({ column: 4, row: 0, columns: 1, rows: 2 })
  })

  it('stretches the last card of a row to the edge, as cards in a row do upstream', () => {
    const { places } = packCards(shapes('card', 'card', 'card', 'card'), 6)
    expect(places[3]).toEqual({ column: 0, row: 2, columns: 6, rows: 2 })
  })

  it('keeps a card that is wider than the page inside it', () => {
    expect(packCards(shapes('wide'), 2).places[0]).toEqual({ column: 0, row: 0, columns: 2, rows: 2 })
  })

  it('leaves a hole below short cards beside a tall one', () => {
    const { places, rows } = packCards(shapes('tall', 'card', 'card'), 6)
    expect(places[1]).toEqual({ column: 2, row: 0, columns: 2, rows: 2 })
    expect(rows).toBe(4)
  })
})

describe('layOutBento', () => {
  const grid = { columns: 3, swipes: false }
  const shelf = (id: string): ScrollerConfig => ({ id, type: 'recently-added', label: id, enabled: true, order: 1, limit: 20, rows: 1 })

  it('gives cards their rows and shelves a whole row of their own', () => {
    const sizes: Partial<Record<DashboardCardType, DashboardCardSize>> = { 'reading-streak': 'slim' }
    const { blocks, rows } = layOutBento([cardItem('currently-reading'), cardItem('reading-streak'), shelfItem(shelf('a')), cardItem('your-week')], {
      grid,
      shelvesPerRow: 1,
      sizeOf: (type) => sizes[type] ?? 'card',
    })

    expect(rows).toEqual([`${BENTO_ROW}px`, `${BENTO_ROW}px`, 'auto', `${BENTO_ROW}px`, `${BENTO_ROW}px`])
    expect(blocks.map((block) => ('area' in block ? block.area : null))).toEqual([
      { gridColumn: '1 / span 2', gridRow: '1 / span 2' },
      { gridColumn: '3 / span 2', gridRow: '1 / span 1' },
      { gridColumn: '1 / span 6', gridRow: '3' },
      { gridColumn: '1 / span 6', gridRow: '4 / span 2' },
    ])
  })

  it('splits a shared row between two shelves', () => {
    const { blocks } = layOutBento([shelfItem(shelf('a')), shelfItem(shelf('b'))], { grid, shelvesPerRow: 2, sizeOf: () => 'card' })
    expect(blocks.map((block) => ('area' in block ? block.area : null))).toEqual([
      { gridColumn: '1 / span 3', gridRow: '1' },
      { gridColumn: '4 / span 3', gridRow: '1' },
    ])
  })
})
