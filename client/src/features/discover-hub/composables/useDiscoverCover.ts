import type { BookCoverDisplayMode, DiscoverSuggestion } from '@bookorbit/types'
import { computed } from 'vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { coverStyleShape } from '@/features/book/lib/cover-style'
import { shelfCoverShape, type ShelfCoverShape } from '@/features/dashboard/lib/shelf-tiles'

/**
 * Fork: Discover covers take the shape of the reader's cover style, as library grids and dashboard
 * shelves do. Sites give a book one picture, so one of the other shape is fitted the way the reader
 * fits covers, rather than cropped to fill.
 */
export function useDiscoverCover() {
  const { coverStyle, bookCoverDisplayMode } = useDisplaySettings()
  const styled = computed<ShelfCoverShape | null>(() => {
    const ratio = coverStyleShape(coverStyle.value)
    return ratio && shelfCoverShape(ratio)
  })

  function shapeOf(own: ShelfCoverShape): ShelfCoverShape {
    return styled.value ?? own
  }
  function fitOf(item: Pick<DiscoverSuggestion, 'coverShape'>): BookCoverDisplayMode {
    return shapeOf(item.coverShape) === item.coverShape ? 'fill-crop' : bookCoverDisplayMode.value
  }

  return { shapeOf, fitOf }
}
