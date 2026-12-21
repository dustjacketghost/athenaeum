import { computed, ref, type Ref } from 'vue'
import { useLocalStorage, useMediaQuery } from '@vueuse/core'

export const SCENE_SKIP_COLUMN_WIDTHS_KEY = 'bookorbit.sceneSkipJobs.columnWidths'
export const SCENE_SKIP_COLUMN_MIN_PX = 64
export const SCENE_SKIP_COLUMN_MAX_PX = 720
export const SCENE_SKIP_COLUMN_STEP_PX = 16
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

/**
 * Fork: column widths the reader set on the Scene skip scans table, kept in this browser. Cells carry
 * `data-col`, and the parts of a cell that may be cut short carry `data-fit` so a column can be fitted to
 * them. Phones keep the table's own layout. Once a width is set the table lays out by the set widths, and
 * the last column, which is never given one, takes the room left; past the card's width the table scrolls.
 */
export function useSceneSkipColumnWidths(table: Ref<HTMLTableElement | null>, columns: readonly SceneSkipResizableColumn[]) {
  const stored = useLocalStorage<Record<string, number>>(SCENE_SKIP_COLUMN_WIDTHS_KEY, {})
  const wideEnough = useMediaQuery('(min-width: 40rem)')
  const shown = columns.map((column) => ({ id: column.id, shown: column.shownWhen ? useMediaQuery(column.shownWhen) : null }))
  const resizable = columns.map((column) => column.id)
  const resizing = ref<string | null>(null)

  const customized = computed(() => Object.keys(stored.value).length > 0)
  const active = computed(() => wideEnough.value && customized.value)
  const tableStyle = computed(() => {
    if (!active.value) return undefined
    const set = shown.reduce((sum, column) => (column.shown && !column.shown.value ? sum : sum + (stored.value[column.id] ?? 0)), 0)
    return { tableLayout: 'fixed' as const, minWidth: `${set + SCENE_SKIP_FILL_MIN_PX}px` }
  })

  let startX = 0
  let startWidth = 0
  let direction = 1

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
    const px = active.value ? stored.value[id] : undefined
    return px === undefined ? undefined : { width: `${px}px` }
  }

  function setWidth(id: string, px: number) {
    stored.value = { ...stored.value, [id]: clamp(px) }
  }

  // The first change holds every column on screen where it is, so only the one being changed moves.
  function holdShownWidths() {
    const next = { ...stored.value }
    for (const id of resizable) {
      if (next[id] !== undefined) continue
      const px = shownWidth(id)
      if (px !== null) next[id] = clamp(px)
    }
    stored.value = next
  }

  function isRtl(id: string): boolean {
    const cell = headerCell(id)
    return cell !== null && getComputedStyle(cell).direction === 'rtl'
  }

  function startResize(id: string, clientX: number): boolean {
    if (!wideEnough.value) return false
    const width = widthOf(id)
    if (width === null) return false
    holdShownWidths()
    resizing.value = id
    startX = clientX
    startWidth = width
    direction = isRtl(id) ? -1 : 1
    return true
  }

  function moveResize(clientX: number) {
    if (resizing.value) setWidth(resizing.value, startWidth + direction * (clientX - startX))
  }

  function endResize() {
    resizing.value = null
  }

  function nudge(id: string, steps: number) {
    if (!wideEnough.value) return
    const width = widthOf(id)
    if (width === null) return
    holdShownWidths()
    setWidth(id, width + (isRtl(id) ? -steps : steps) * SCENE_SKIP_COLUMN_STEP_PX)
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
    setWidth(id, Math.ceil(widest))
  }

  function reset() {
    resizing.value = null
    stored.value = {}
  }

  return { wideEnough, customized, active, tableStyle, resizing, widthOf, widthStyle, startResize, moveResize, endResize, nudge, fit, reset }
}
