import type { BookCard, CoverAspectRatio, CoverMedium, CoverStyle } from '@bookorbit/types'

export type StyledCardCover = {
  coverAspectRatio: CoverAspectRatio
  /** The slot to ask for by name, or undefined when the book's default face already is that slot. */
  coverMedium: CoverMedium | undefined
  /** False when the book has no cover of the chosen kind, so the card draws the placeholder in its shape. */
  hasArt: boolean
}

const STYLE_MEDIUM: Record<Exclude<CoverStyle, 'auto'>, CoverMedium> = { audio: 'audio', ebook: 'ebook' }

export function coverStyleMedium(style: CoverStyle): CoverMedium | null {
  return style === 'audio' || style === 'ebook' ? STYLE_MEDIUM[style] : null
}

/** The tile shape every book grid takes under this cover style, or null when each book keeps its own. */
export function coverStyleShape(style: CoverStyle): CoverAspectRatio | null {
  const medium = coverStyleMedium(style)
  if (!medium) return null
  return medium === 'audio' ? '1/1' : '2/3'
}

/**
 * What a card shows under a cover style other than `auto`: the cover of that kind, never the other kind fitted into
 * its frame. A book whose covers have not moved into slots yet carries no `coverSlots`, so its default face counts
 * only when that face already has the chosen shape.
 */
export function styledCardCover(book: Pick<BookCard, 'coverAspectRatio' | 'coverSlots' | 'hasCover'>, style: CoverStyle): StyledCardCover | null {
  const shape = coverStyleShape(style)
  const medium = coverStyleMedium(style)
  if (!shape || !medium) return null
  const facesThisSlot = book.coverAspectRatio === shape
  const hasArt = book.hasCover && (book.coverSlots ? book.coverSlots[medium] : facesThisSlot)
  return { coverAspectRatio: shape, coverMedium: hasArt && !facesThisSlot ? medium : undefined, hasArt }
}
