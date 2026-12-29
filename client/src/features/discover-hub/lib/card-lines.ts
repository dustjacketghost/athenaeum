import type { DiscoverSuggestion } from '@bookorbit/types'
import { discoveryCardLabel, type DiscoveryCardInfo } from '@/features/discover/lib/card-info'

type Translate = (key: string, values?: Record<string, unknown>) => string

export interface CardLine {
  key: number
  kind: 'label' | 'series'
  text: string
  primary: boolean
}

/** "The Expanse #6.5"; empty for a book outside a series. */
export function seriesText({ seriesName, seriesIndex }: { seriesName?: string | null; seriesIndex?: string | number | null }): string {
  const name = seriesName?.trim()
  if (!name) return ''
  return seriesIndex === undefined || seriesIndex === null || seriesIndex === '' ? name : `${name} #${seriesIndex}`
}

/**
 * Fork: the lines under a cover: the two the Appearance settings pick, with the series between them
 * unless one of the two is the series already. Every card gets the same number of lines, blank ones
 * last, so a book outside a series moves its author up and the covers stay lined up.
 */
export function cardLines(t: Translate, item: DiscoverSuggestion, info: DiscoveryCardInfo): CardLine[] {
  if (info.mode !== 'below-cover') return []
  const { primary, secondary } = info
  if (primary === 'hidden' && secondary === 'hidden') return []
  const small: Pick<CardLine, 'kind' | 'text'>[] = []
  if (!primary.startsWith('series') && !secondary.startsWith('series')) small.push({ kind: 'series', text: seriesText(item) })
  if (secondary !== 'hidden') small.push({ kind: 'label', text: discoveryCardLabel(t, item, secondary) })
  const lines = [...small.filter((line) => line.text), ...small.filter((line) => !line.text).map(({ text }) => ({ kind: 'label' as const, text }))]
  return [
    ...(primary === 'hidden' ? [] : [{ key: 0, kind: 'label' as const, text: discoveryCardLabel(t, item, primary), primary: true }]),
    ...lines.map((line, index) => ({ ...line, key: index + 1, primary: false })),
  ]
}
