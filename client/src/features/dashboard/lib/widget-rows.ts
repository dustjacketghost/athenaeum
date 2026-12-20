import type { DashboardCardType } from './board-order'

export const WIDGET_GAP = 16
/** Cards side by side are at least this wide, which is what their fullest headers need. */
const SMALLEST_CARD = 336
/** Narrower than this, a page shows one card at a time. */
const SINGLE_COLUMN_BELOW = 2 * SMALLEST_CARD + WIDGET_GAP
const THREE_COLUMNS_FROM = 3 * SMALLEST_CARD + 2 * WIDGET_GAP
const CARD_WIDTH = 360
const MAX_COLUMNS = 6

/** Rows are planned for three cards on a phone too, where they are swiped sideways. */
export interface WidgetGrid {
  columns: number
  swipes: boolean
}

export function widgetGrid(width: number): WidgetGrid {
  if (width < SINGLE_COLUMN_BELOW) return { columns: 3, swipes: true }
  if (width < THREE_COLUMNS_FROM) return { columns: 2, swipes: false }
  const fitting = Math.floor((width + WIDGET_GAP) / (CARD_WIDTH + WIDGET_GAP))
  return { columns: Math.min(MAX_COLUMNS, Math.max(3, fitting)), swipes: false }
}

/** Fork: a card's width in thirds of a standard card, so cards can be resized in steps. */
export const CARD_SPAN = 3
/** Fork: the narrowest a card can be made, two thirds of a standard card. */
export const MIN_CARD_SPAN = 2
/** Fork: the widest a saved size can be, a whole row of the widest page. */
export const MAX_CARD_SPAN = MAX_COLUMNS * CARD_SPAN

/** Fork: how many span steps fit in one row. */
export function rowSpan(columns: number): number {
  return columns * CARD_SPAN
}

/**
 * Splits cards over as few rows as hold them, evenly, fuller rows first, so no card ends up alone.
 * Fork: a card takes the room its span gives it, so resized cards share rows by width, not by count.
 */
export function widgetRows(
  types: readonly DashboardCardType[],
  columns: number,
  spanOf: (type: DashboardCardType) => number = () => CARD_SPAN,
): DashboardCardType[][] {
  const capacity = rowSpan(columns)
  const spans = types.map((type) => Math.min(capacity, spanOf(type)))
  let left = spans.reduce((sum, span) => sum + span, 0)
  const rowCount = Math.ceil(left / capacity)
  const rows: DashboardCardType[][] = []
  let at = 0
  while (at < types.length) {
    const target = Math.ceil(left / Math.max(1, rowCount - rows.length))
    const row: DashboardCardType[] = []
    let used = 0
    while (at < types.length && used < target && used + spans[at]! <= capacity) {
      row.push(types[at]!)
      used += spans[at]!
      at += 1
    }
    rows.push(row)
    left -= used
  }
  return rows
}

/** A swiped card leaves this much of the next one in view. */
export const SWIPE_PEEK = 24

/** The `flex-basis` of each card in a row of `count`, a pixel short so rounding never pushes the last one onto a new line. */
export function cardBasis(count: number): string {
  return `calc((100% - ${(count - 1) * WIDGET_GAP}px) / ${count} - 1px)`
}

/** Fork: the `flex-basis` of a card that takes `span` of a row whose cards add up to `total`. */
export function spanBasis(span: number, total: number, count: number): string {
  return `calc((100% - ${(count - 1) * WIDGET_GAP}px) * ${span} / ${total} - 1px)`
}
