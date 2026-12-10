import type { SeriesIndex, StoryCastMember, StoryCastTie } from '@bookorbit/types'

export interface RecapPersonTie extends StoryCastTie {
  /** The earlier book the tie was first found in, when the person spans several. */
  bookNumber: string | null
}

export interface RecapPerson {
  name: string
  kind: StoryCastMember['kind']
  aliases: string[]
  note: string | null
  ties: RecapPersonTie[]
  /** The latest book the note comes from. */
  bookNumber: string | null
}

export interface RecapSegment {
  text: string
  person: RecapPerson | null
}

/** How many ties a name's card shows; the cast already puts the telling ones first. */
export const RECAP_PERSON_MAX_TIES = 4

/** Names shorter than this, or not starting with a capital, are too easy to find by accident. */
const MIN_NAME_LENGTH = 3

function bookNumber(seriesIndex: SeriesIndex | null): string | null {
  return seriesIndex === null ? null : String(Number(seriesIndex))
}

function fold(name: string): string {
  return name.trim().toLocaleLowerCase()
}

function tieKey(tie: StoryCastTie): string {
  return `${tie.type}|${tie.outgoing || tie.symmetric ? 'out' : 'in'}|${fold(tie.otherName)}`
}

/**
 * One person per name across the earlier books, oldest first, so the newest note wins (with its book) and
 * each tie keeps the book it was first found in. People of different books are matched by any shared
 * name; two people of one book never are, since its guide already told them apart.
 */
export function mergeCasts(books: readonly { seriesIndex: SeriesIndex | null; cast: readonly StoryCastMember[] }[]): RecapPerson[] {
  const people: RecapPerson[] = []
  const byName = new Map<string, RecapPerson>()
  const spansBooks = books.filter((book) => book.cast.length > 0).length > 1
  for (const book of books) {
    const number = bookNumber(book.seriesIndex)
    const fromThisBook = new Set<RecapPerson>()
    for (const member of book.cast) {
      const names = [member.name, ...member.aliases]
      const found = names
        .map((name) => byName.get(fold(name)))
        .find((person) => person !== undefined && person.kind === member.kind && !fromThisBook.has(person))
      const person = found ?? { name: member.name, kind: member.kind, aliases: [], note: null, ties: [], bookNumber: null }
      if (!found) people.push(person)
      fromThisBook.add(person)
      if (member.note !== null) {
        person.note = member.note
        person.bookNumber = number
      }
      const known = new Set([person.name, ...person.aliases].map(fold))
      for (const name of names) {
        if (!known.has(fold(name))) person.aliases.push(name)
        known.add(fold(name))
      }
      for (const tie of member.ties) person.ties.push({ ...tie, bookNumber: spansBooks ? number : null })
      for (const name of names) if (!byName.has(fold(name))) byName.set(fold(name), person)
    }
  }
  const owners = soleOwners(people)
  for (const person of people) person.ties = distinctTies(person.ties, owners)
  return people
}

/** Each folded name with the one person it belongs to; a name two people share maps to null. */
function soleOwners(people: readonly RecapPerson[]): Map<string, RecapPerson | null> {
  const owners = new Map<string, RecapPerson | null>()
  for (const person of people) {
    for (const name of [person.name, ...person.aliases]) {
      const key = fold(name)
      const owner = owners.get(key)
      owners.set(key, owner === undefined || owner === person ? person : null)
    }
  }
  return owners
}

/**
 * One tie per relationship once the other side's names are merged too ("Wren" in book 1 and
 * "Wren Hale" in book 2), keeping the first, which carries the earliest book.
 */
function distinctTies(ties: readonly RecapPersonTie[], owners: ReadonlyMap<string, RecapPerson | null>): RecapPersonTie[] {
  const seen = new Set<string>()
  const out: RecapPersonTie[] = []
  for (const tie of ties) {
    const otherName = owners.get(fold(tie.otherName))?.name ?? tie.otherName
    const key = tieKey({ ...tie, otherName })
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...tie, otherName })
  }
  return out
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function usable(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= MIN_NAME_LENGTH && /^\p{Lu}/u.test(trimmed)
}

/**
 * Splits recap text into plain runs and the names of people in the cast. Longer names win, so
 * "Oren Hale" is one name rather than "Oren" and a stray "Hale". A name two people share is left
 * plain, since tapping it could show the wrong one.
 */
export function recapSegments(text: string, people: readonly RecapPerson[]): RecapSegment[] {
  const owners = new Map<string, RecapPerson | null>()
  for (const person of people) {
    for (const name of [person.name, ...person.aliases]) {
      if (!usable(name)) continue
      const trimmed = name.trim()
      const owner = owners.get(trimmed)
      owners.set(trimmed, owner === undefined || owner === person ? person : null)
    }
  }
  const names = [...owners.entries()].filter(([, person]) => person !== null).map(([name]) => name)
  if (names.length === 0 || text.length === 0) return text.length > 0 ? [{ text, person: null }] : []
  names.sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'gu')
  const segments: RecapSegment[] = []
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const at = match.index
    if (at > last) segments.push({ text: text.slice(last, at), person: null })
    segments.push({ text: match[0], person: owners.get(match[0]) ?? null })
    last = at + match[0].length
  }
  if (last < text.length) segments.push({ text: text.slice(last), person: null })
  return segments
}
