/** Fork: reading a list of books to mark explicit, from a CSV file or from ids typed or pasted in. */

export interface ExplicitListGroup {
  key: string
  category: string
  confidence: string
  bookIds: number[]
}

export type ExplicitListParse =
  { kind: 'ids'; bookIds: number[] } | { kind: 'groups'; groups: ExplicitListGroup[] } | { kind: 'error'; reason: 'empty' | 'noIdColumn' }

const ID_COLUMNS = ['bookid', 'book id', 'book_id', 'id']

/** Splits CSV text into rows of cells, following quoted cells across commas, quotes and line breaks. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''))
}

function toBookId(value: string | undefined): number | null {
  const trimmed = value?.trim() ?? ''
  if (!/^\d+$/.test(trimmed)) return null
  const id = Number(trimmed)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** Book ids typed or pasted in, separated by anything that is not a digit. Each id once, in order. */
export function parseBookIds(text: string): number[] {
  const ids = new Set<number>()
  for (const part of text.split(/\D+/)) {
    const id = toBookId(part)
    if (id !== null) ids.add(id)
  }
  return [...ids]
}

/**
 * A CSV with a book id column. When it also has a Category column (as the explicit content review has),
 * its rows are grouped by Category and Confidence so a person can choose which groups to mark.
 */
export function parseExplicitCsv(text: string): ExplicitListParse {
  const rows = parseCsvRows(text)
  if (rows.length === 0) return { kind: 'error', reason: 'empty' }
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase())
  const idColumn = header.findIndex((name) => ID_COLUMNS.includes(name))
  if (idColumn === -1) return { kind: 'error', reason: 'noIdColumn' }
  const categoryColumn = header.indexOf('category')
  const confidenceColumn = header.indexOf('confidence')
  const body = rows.slice(1)

  if (categoryColumn === -1) {
    const ids = new Set<number>()
    for (const cells of body) {
      const id = toBookId(cells[idColumn])
      if (id !== null) ids.add(id)
    }
    return ids.size === 0 ? { kind: 'error', reason: 'empty' } : { kind: 'ids', bookIds: [...ids] }
  }

  const groups = new Map<string, ExplicitListGroup>()
  const seen = new Set<number>()
  for (const cells of body) {
    const id = toBookId(cells[idColumn])
    if (id === null || seen.has(id)) continue
    seen.add(id)
    const category = cells[categoryColumn]?.trim() ?? ''
    const confidence = confidenceColumn === -1 ? '' : (cells[confidenceColumn]?.trim() ?? '')
    const key = `${category}\u0000${confidence}`
    let group = groups.get(key)
    if (!group) {
      group = { key, category, confidence, bookIds: [] }
      groups.set(key, group)
    }
    group.bookIds.push(id)
  }
  if (groups.size === 0) return { kind: 'error', reason: 'empty' }
  return { kind: 'groups', groups: [...groups.values()] }
}

/** Ticked at first: confirmed explicit books only, so likely ones wait for a person's choice. */
export function isDefaultGroup(group: ExplicitListGroup): boolean {
  if (group.category.toLowerCase() !== 'explicit') return false
  return group.confidence === '' || group.confidence.toLowerCase() === 'high'
}

/** Splits a long list into the parts one request may carry. */
export function chunkIds(ids: readonly number[], size: number): number[][] {
  const chunks: number[][] = []
  for (let at = 0; at < ids.length; at += size) chunks.push(ids.slice(at, at + size))
  return chunks
}
