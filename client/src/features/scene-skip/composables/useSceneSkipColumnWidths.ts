import { computed, ref, watch, type Ref } from 'vue'
import { useLocalStorage, useMediaQuery } from '@vueuse/core'

export const SCENE_SKIP_COLUMN_WIDTHS_KEY = 'bookorbit.sceneSkipJobs.columnWidths'
export const SCENE_SKIP_COLUMN_MIN_PX = 64
export const SCENE_SKIP_COLUMN_MAX_PX = 720
export const SCENE_SKIP_COLUMN_STEP_PX = 16
/** For a column that was hidden on the screen where the other widths were set. */
export const SCENE_SKIP_COLUMN_DEFAULT_PX = 160
/** Room for the drag handle beside a header label when a column is fitted to its contents. */
const FIT_HANDLE_PX = 12
/** The least the last column, which takes the room left over, is squeezed to before the table scrolls. */
export const SCENE_SKIP_FILL_MIN_PX = 80

export interface SceneSkipResizableColumn {
  id: string
  /** A media query the column is shown under, when it is hidden on smaller screens. */
  shownWhen?: string
}

function clamp(px: number): number {
  return Math.round(Math.min(SCENE_SKIP_COLUMN_MAX_PX, Math.max(SCENE_SKIP_COLUMN_MIN_PX, px)))
}

function horizontalPadding(element: HTMLElement): number {
  const style = getComputedStyle(element)
  return (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
}

// A cut-short block is as wide as its column, so its text is measured on its own.
function contentWidth(part: HTMLElement): number {
  const range = document.createRange()
  range.selectNodeContents(part)
  const text = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect().width : 0
  return text > 0 ? text + horizontalPadding(part) : part.scrollWidth
}

// Browsers that refuse site storage throw on reading `localStorage`, so widths then last until the page closes.
function widthStore(): Ref<Record<string, number>> {
  try {
    void window.localStorage
  } catch {
    return ref({})
  }
  return useLocalStorage<Record<string, number>>(SCENE_SKIP_COLUMN_WIDTHS_KEY, {})
}

/**
 * Fork: column widths the reader set on the Scene skip scans table, kept in this browser. Cells carry
 * `data-col`, and the parts of a cell that may be cut short carry `data-fit` so a column can be fitted to
 * them. Phones keep the table's own layout. Once a width is set the table lays out by the set widths, and
 * the last column, which is never given one, takes the room left; past the card's width the table scrolls.
 */
export function useSceneSkipColumnWidths(table: Ref<HTMLTableElement | null>, columns: readonly SceneSkipResizableColumn[]) {
  const stored = widthStore()
  const wideEnough = useMediaQuery('(min-width: 40rem)')
  const shown = columns.map((column) => ({ id: column.id, shown: column.shownWhen ? useMediaQuery(column.shownWhen) : null }))
  const resizable = columns.map((column) => column.id)
  const resizing = ref<string | null>(null)

  const customized = computed(() => Object.keys(stored.value).length > 0)
  const active = computed(() => wideEnough.value && customized.value)
  const tableStyle = computed(() => {
    if (!active.value) return undefined
    const set = shown.reduce((sum, column) => (column.shown && !column.shown.value ? sum : sum + laidOutWidth(column.id)), 0)
    return { tableLayout: 'fixed' as const, minWidth: `${set + SCENE_SKIP_FILL_MIN_PX}px` }
  })

  let startX = 0
  let startWidth = 0
  let direction = 1
  let pointer: number | null = null

  watch(wideEnough, (wide) => {
    if (!wide) endResize()
  })

  function laidOutWidth(id: string): number {
    return stored.value[id] ?? SCENE_SKIP_COLUMN_DEFAULT_PX
  }

  function headerCell(id: string): HTMLElement | null {
    return table.value?.querySelector<HTMLElement>(`th[data-col="${id}"]`) ?? null
  }

  function shownWidth(id: string): number | null {
    const width = headerCell(id)?.getBoundingClientRect().width ?? 0
    return width > 0 ? width : null
  }

  function widthOf(id: string): number | null {
    return stored.value[id] ?? shownWidth(id)
  }

  function widthStyle(id: string): { width: string } | undefined {
    return active.value && resizable.includes(id) ? { width: `${laidOutWidth(id)}px` } : undefined
  }

  function storeWidth(id: string, px: number) {
    stored.value = { ...stored.value, [id]: clamp(px) }
  }

  // The first change holds every column on screen where it is, so only the one being changed moves.
  function holdShownWidths() {
    const next = { ...stored.value }
    for (const id of resizable) {
      if (next[id] !== undefined) continue
      const px = shownWidth(id)
      if (px !== null) next[id] = Math.round(px)
    }
    stored.value = next
  }

  function isRtl(id: string): boolean {
    const cell = headerCell(id)
    return cell !== null && getComputedStyle(cell).direction === 'rtl'
  }

  function startResize(id: string, clientX: number, pointerId: number | null = null): boolean {
    if (!wideEnough.value || resizing.value !== null) return false
    const width = widthOf(id)
    if (width === null) return false
    holdShownWidths()
    resizing.value = id
    pointer = pointerId
    startX = clientX
    startWidth = width
    direction = isRtl(id) ? -1 : 1
    return true
  }

  function owns(pointerId: number | null): boolean {
    return pointer === null || pointerId === null || pointer === pointerId
  }

  function moveResize(clientX: number, pointerId: number | null = null) {
    if (resizing.value && owns(pointerId)) storeWidth(resizing.value, startWidth + direction * (clientX - startX))
  }

  function endResize(pointerId: number | null = null) {
    if (!owns(pointerId)) return
    resizing.value = null
    pointer = null
  }

  function nudge(id: string, steps: number) {
    if (!wideEnough.value) return
    const width = widthOf(id)
    if (width === null) return
    holdShownWidths()
    storeWidth(id, width + (isRtl(id) ? -steps : steps) * SCENE_SKIP_COLUMN_STEP_PX)
  }

  function fit(id: string) {
    if (!wideEnough.value || !table.value) return
    let widest = 0
    for (const cell of table.value.querySelectorAll<HTMLElement>(`[data-col="${id}"]`)) {
      const padding = horizontalPadding(cell) + (cell.tagName === 'TH' ? FIT_HANDLE_PX : 0)
      for (const part of cell.querySelectorAll<HTMLElement>('[data-fit]')) widest = Math.max(widest, contentWidth(part) + padding)
    }
    if (widest === 0) return
    holdShownWidths()
    storeWidth(id, Math.ceil(widest))
  }

  function reset() {
    endResize()
    stored.value = {}
  }

  return { wideEnough, customized, active, tableStyle, resizing, widthOf, widthStyle, startResize, moveResize, endResize, nudge, fit, reset }
}
