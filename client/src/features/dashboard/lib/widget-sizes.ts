import { WIDGET_TYPE, type DashboardCardSize, type DashboardCardSizes, type WidgetType } from '@bookorbit/types'

import type { DashboardCardType } from './board-order'

/** Fork: every card starts at the size the upstream dashboard draws. */
export const DEFAULT_CARD_SIZE: DashboardCardSize = 'card'

/** Fork: how many grid columns and rows each size covers. A standard card is two by two. */
export const CARD_SHAPES: Record<DashboardCardSize, { columns: number; rows: number }> = {
  slim: { columns: 2, rows: 1 },
  strip: { columns: 4, rows: 1 },
  narrow: { columns: 1, rows: 2 },
  card: { columns: 2, rows: 2 },
  wide: { columns: 4, rows: 2 },
  tall: { columns: 2, rows: 4 },
}

/** Fork: the sizes each card is drawn for, smallest first. A card offers only what it has something to show in. */
export const WIDGET_SIZES: Record<DashboardCardType, readonly DashboardCardSize[]> = {
  [WIDGET_TYPE.READING_STREAK]: ['slim', 'narrow', 'card', 'wide'],
  [WIDGET_TYPE.READING_GOAL]: ['slim', 'narrow', 'card', 'wide'],
  [WIDGET_TYPE.CURRENTLY_READING]: ['slim', 'card', 'wide', 'tall'],
  [WIDGET_TYPE.PICK_FOR_ME]: ['slim', 'card', 'wide'],
  [WIDGET_TYPE.UPCOMING_RELEASES]: ['slim', 'narrow', 'card', 'wide'],
  [WIDGET_TYPE.YOUR_WEEK]: ['slim', 'card', 'wide'],
  [WIDGET_TYPE.YOUR_AUTHORS]: ['slim', 'card', 'wide'],
  [WIDGET_TYPE.TIME_TO_READ]: ['slim', 'card'],
  [WIDGET_TYPE.YOUR_SERIES]: ['card', 'wide', 'tall'],
  [WIDGET_TYPE.HIGHLIGHT_OF_THE_DAY]: ['strip', 'card', 'wide'],
  [WIDGET_TYPE.MONTHLY_CHALLENGE]: ['slim', 'card'],
  [WIDGET_TYPE.WHERE_WERE_WE]: ['card', 'wide'],
  [WIDGET_TYPE.ON_ITS_WAY]: ['card', 'wide'],
  'get-started': ['card'],
}

/** Fork: whether `size` is one that `type` is drawn for. */
export function fitsCard(type: string, size: unknown): size is DashboardCardSize {
  return Object.hasOwn(WIDGET_SIZES, type) && WIDGET_SIZES[type as DashboardCardType].includes(size as DashboardCardSize)
}

/** Fork: saved sizes this dashboard can draw. Standard sizes are left out, so a card at its default has no entry. */
export function normalizeCardSizes(raw: unknown): DashboardCardSizes {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const sizes: DashboardCardSizes = {}
  for (const [type, size] of Object.entries(raw as Record<string, unknown>)) {
    if (size !== DEFAULT_CARD_SIZE && fitsCard(type, size)) sizes[type as WidgetType] = size
  }
  return sizes
}

/** Fork: whether two sets of sizes give every card the same size, whatever order their keys are in. */
export function sameCardSizes(a: DashboardCardSizes, b: DashboardCardSizes): boolean {
  const left = normalizeCardSizes(a)
  const right = normalizeCardSizes(b)
  const types = Object.keys(left) as WidgetType[]
  return types.length === Object.keys(right).length && types.every((type) => left[type] === right[type])
}

/** Fork: the size of `type` in `sizes`. */
export function sizeIn(sizes: DashboardCardSizes, type: string): DashboardCardSize {
  const size = sizes[type as WidgetType]
  return size && fitsCard(type, size) ? size : DEFAULT_CARD_SIZE
}
