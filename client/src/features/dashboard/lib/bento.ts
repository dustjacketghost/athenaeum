import type { DashboardCardSize } from '@bookorbit/types'

import { cardItem, shelfRows, type BoardBlock, type BoardItem, type CardItem, type DashboardCardType, type ShelfItem } from './board-order'
import type { ShelfCoverShape } from './shelf-tiles'
import { CARD_SHAPES, DEFAULT_CARD_SIZE } from './widget-sizes'
import type { WidgetGrid } from './widget-rows'

/** Fork: the height of one grid row. Two rows and the gap between them are the height of an upstream card. */
export const BENTO_ROW = 101
export const BENTO_ROW_GAP = 18

export interface BentoPlace {
  /** First grid column and row, counted from 0. */
  column: number
  row: number
  columns: number
  rows: number
}

export interface BentoShape {
  columns: number
  rows: number
  /** Whether the card may stretch to the edge of the page. A size the reader picked stays as picked. */
  grows?: boolean
}

/**
 * Fork: puts cards on a grid `width` columns wide, each in the first place it fits, so a small
 * card fills a hole a bigger one left. A card that `grows` and ends with nothing after it to the
 * edge of the page stretches to that edge, as cards in a row do upstream.
 */
export function packCards(shapes: readonly BentoShape[], width: number): { places: BentoPlace[]; rows: number } {
  const taken: boolean[][] = []
  const isFree = (row: number, column: number) => !taken[row]?.[column]
  const fits = (row: number, column: number, columns: number, rows: number) => {
    for (let r = row; r < row + rows; r += 1) for (let c = column; c < column + columns; c += 1) if (!isFree(r, c)) return false
    return true
  }
  const take = ({ row, column, columns, rows }: BentoPlace) => {
    for (let r = row; r < row + rows; r += 1) {
      taken[r] ??= []
      for (let c = column; c < column + columns; c += 1) taken[r]![c] = true
    }
  }

  const places = shapes.map((shape): BentoPlace => {
    const columns = Math.min(shape.columns, width)
    for (let row = 0; ; row += 1) {
      for (let column = 0; column + columns <= width; column += 1) {
        if (!fits(row, column, columns, shape.rows)) continue
        const place = { column, row, columns, rows: shape.rows }
        take(place)
        return place
      }
    }
  })

  for (const [at, place] of places.entries()) {
    if (!shapes[at]!.grows) continue
    let room = 0
    while (place.column + place.columns + room < width && fits(place.row, place.column + place.columns + room, 1, place.rows)) room += 1
    if (room === 0 || place.column + place.columns + room !== width) continue
    take({ ...place, column: place.column + place.columns, columns: room })
    place.columns += room
  }

  return { places, rows: taken.length }
}

/** Runs of neighbours of one kind, in order. */
function runs(items: readonly BoardItem[]): BoardItem[][] {
  const found: BoardItem[][] = []
  for (const item of items) {
    const run = found.at(-1)
    if (run && run[0]!.kind === item.kind) run.push(item)
    else found.push([item])
  }
  return found
}

function area(place: BentoPlace, firstRow: number): { gridColumn: string; gridRow: string } {
  return { gridColumn: `${place.column + 1} / span ${place.columns}`, gridRow: `${firstRow + place.row + 1} / span ${place.rows}` }
}

/**
 * Fork: the page as one grid, two columns to a standard card. Cards take the shape of their size;
 * shelves take whole rows as they do upstream, or half of one when two share it. `rows` are the
 * grid's row heights, top to bottom.
 */
export function layOutBento(
  items: readonly BoardItem[],
  {
    grid,
    shelvesPerRow,
    discoveryShape,
    sizeOf,
  }: { grid: WidgetGrid; shelvesPerRow: number; discoveryShape?: ShelfCoverShape; sizeOf: (type: DashboardCardType) => DashboardCardSize },
): { blocks: BoardBlock[]; rows: string[] } {
  const width = grid.columns * 2
  const rows: string[] = []
  const blocks = runs(items).flatMap((run): BoardBlock[] => {
    if (run[0]!.kind === 'shelf') {
      return shelfRows(run as ShelfItem[], shelvesPerRow, discoveryShape).flatMap((row) => {
        const line = rows.push('auto')
        const share = width / row.length
        return row.map((item, at): BoardBlock => ({
          kind: 'shelf',
          key: item.key,
          item,
          shared: row.length > 1,
          area: { gridColumn: `${at * share + 1} / span ${share}`, gridRow: `${line}` },
        }))
      })
    }

    const types = (run as CardItem[]).map((item) => item.type)
    const sizes = types.map(sizeOf)
    const { places, rows: used } = packCards(
      sizes.map((size) => ({ ...CARD_SHAPES[size], grows: size === DEFAULT_CARD_SIZE })),
      width,
    )
    const firstRow = rows.length
    rows.push(...Array.from({ length: used }, () => `${BENTO_ROW}px`))
    return types.map((type, at): BoardBlock => ({
      kind: 'card',
      key: cardItem(type).key,
      type,
      basis: '',
      row: `row-${firstRow + places[at]!.row}`,
      size: sizes[at],
      area: area(places[at]!, firstRow),
    }))
  })
  return { blocks, rows }
}
