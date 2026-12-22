import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  SCENE_SKIP_COLUMN_DEFAULT_PX,
  SCENE_SKIP_COLUMN_MIN_PX,
  SCENE_SKIP_FILL_MIN_PX,
  SCENE_SKIP_COLUMN_STEP_PX,
  SCENE_SKIP_COLUMN_WIDTHS_KEY,
  useSceneSkipColumnWidths,
} from '../composables/useSceneSkipColumnWidths'

const COLUMNS = [{ id: 'book' }, { id: 'result' }, { id: 'scanned', shownWhen: '(min-width: 64rem)' }]
const SHOWN: Record<string, number> = { book: 300, result: 120, scanned: 0 }

let wide = true

function mockMatchMedia() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: wide,
      media: query,
      addEventListener: vi.fn<() => void>(),
      removeEventListener: vi.fn<() => void>(),
      addListener: vi.fn<() => void>(),
      removeListener: vi.fn<() => void>(),
    })),
  )
}

function buildTable(): HTMLTableElement {
  const table = document.createElement('table')
  table.innerHTML = `
    <thead><tr>
      <th data-col="book"><span data-fit>Book</span></th>
      <th data-col="result"><span data-fit>Result</span></th>
      <th data-col="scanned"><span data-fit>Scanned</span></th>
    </tr></thead>
    <tbody><tr>
      <td data-col="book" style="padding: 0 12px 0 16px"><span data-fit>A long title</span></td>
      <td data-col="result"><span data-fit>2 scenes</span></td>
      <td data-col="scanned"><span data-fit>Dec 21, 2026, 4:32 PM</span></td>
    </tr></tbody>`
  for (const th of table.querySelectorAll<HTMLElement>('th')) {
    const width = SHOWN[th.dataset.col!]
    th.getBoundingClientRect = () => ({ width }) as DOMRect
  }
  document.body.appendChild(table)
  return table
}

function setup() {
  const table = ref<HTMLTableElement | null>(buildTable())
  const scope = effectScope()
  const widths = scope.run(() => useSceneSkipColumnWidths(table, COLUMNS))!
  return { widths, table, scope }
}

function stored(): Record<string, number> {
  return JSON.parse(localStorage.getItem(SCENE_SKIP_COLUMN_WIDTHS_KEY) ?? '{}')
}

describe('useSceneSkipColumnWidths', () => {
  beforeEach(() => {
    wide = true
    mockMatchMedia()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('holds the other shown columns where they are and moves only the dragged one', async () => {
    const { widths, scope } = setup()
    expect(widths.active.value).toBe(false)
    expect(widths.startResize('result', 500)).toBe(true)
    widths.moveResize(560)
    widths.endResize()
    await nextTick()
    expect(stored()).toEqual({ book: 300, result: 180 })
    expect(widths.widthStyle('result')).toEqual({ width: '180px' })
    expect(widths.widthStyle('scanned')).toEqual({ width: `${SCENE_SKIP_COLUMN_DEFAULT_PX}px` })
    expect(widths.widthStyle('cost')).toBeUndefined()
    expect(widths.active.value).toBe(true)
    expect(widths.tableStyle.value).toEqual({
      tableLayout: 'fixed',
      minWidth: `${300 + 180 + SCENE_SKIP_COLUMN_DEFAULT_PX + SCENE_SKIP_FILL_MIN_PX}px`,
    })
    scope.stop()
  })

  it('follows only the pointer that started the drag', () => {
    const { widths, scope } = setup()
    expect(widths.startResize('result', 500, 1)).toBe(true)
    expect(widths.startResize('book', 500, 2)).toBe(false)
    widths.moveResize(600, 2)
    widths.endResize(2)
    expect(widths.resizing.value).toBe('result')
    widths.moveResize(520, 1)
    widths.endResize(1)
    expect(widths.resizing.value).toBeNull()
    expect(widths.widthOf('result')).toBe(140)
    scope.stop()
  })

  it('keeps a width that is wider than the drag limit when another column is changed', () => {
    SHOWN.book = 900
    const { widths, scope } = setup()
    widths.nudge('result', 1)
    expect(widths.widthOf('book')).toBe(900)
    SHOWN.book = 300
    scope.stop()
  })

  it('still works when the browser refuses site storage', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError')
      },
    })
    try {
      const { widths, scope } = setup()
      widths.nudge('book', 1)
      expect(widths.widthOf('book')).toBe(300 + SCENE_SKIP_COLUMN_STEP_PX)
      scope.stop()
    } finally {
      Object.defineProperty(window, 'localStorage', descriptor)
    }
  })

  it('never makes a column narrower than the smallest width', () => {
    const { widths, scope } = setup()
    widths.startResize('book', 500)
    widths.moveResize(-1000)
    expect(widths.widthOf('book')).toBe(SCENE_SKIP_COLUMN_MIN_PX)
    scope.stop()
  })

  it('widens and narrows a column a step at a time from the keyboard', () => {
    const { widths, scope } = setup()
    widths.nudge('book', 1)
    expect(widths.widthOf('book')).toBe(300 + SCENE_SKIP_COLUMN_STEP_PX)
    widths.nudge('book', -2)
    expect(widths.widthOf('book')).toBe(300 - SCENE_SKIP_COLUMN_STEP_PX)
    scope.stop()
  })

  it('fits a column to the widest of its cells, padding included', () => {
    const { widths, table, scope } = setup()
    for (const part of table.value!.querySelectorAll<HTMLElement>('[data-col="book"] [data-fit]')) {
      Object.defineProperty(part, 'scrollWidth', { value: part.closest('th') ? 40 : 410 })
    }
    widths.fit('book')
    expect(widths.widthOf('book')).toBe(410 + 28)
    scope.stop()
  })

  it('leaves widths of columns hidden on this screen out of the table width', () => {
    wide = true
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: !query.includes('64rem'),
        media: query,
        addEventListener: vi.fn<() => void>(),
        removeEventListener: vi.fn<() => void>(),
      })),
    )
    localStorage.setItem(SCENE_SKIP_COLUMN_WIDTHS_KEY, JSON.stringify({ book: 300, scanned: 200 }))
    const { widths, scope } = setup()
    expect(widths.tableStyle.value?.minWidth).toBe(`${300 + SCENE_SKIP_COLUMN_DEFAULT_PX + SCENE_SKIP_FILL_MIN_PX}px`)
    scope.stop()
  })

  it('goes back to the normal widths on reset', async () => {
    const { widths, scope } = setup()
    widths.nudge('book', 1)
    widths.reset()
    await nextTick()
    expect(widths.customized.value).toBe(false)
    expect(widths.widthStyle('book')).toBeUndefined()
    expect(stored()).toEqual({})
    scope.stop()
  })

  it('leaves the layout alone on a phone', () => {
    wide = false
    mockMatchMedia()
    localStorage.setItem(SCENE_SKIP_COLUMN_WIDTHS_KEY, JSON.stringify({ book: 500 }))
    const { widths, scope } = setup()
    expect(widths.widthStyle('book')).toBeUndefined()
    expect(widths.startResize('book', 10)).toBe(false)
    widths.nudge('book', 1)
    expect(stored()).toEqual({ book: 500 })
    scope.stop()
  })
})
