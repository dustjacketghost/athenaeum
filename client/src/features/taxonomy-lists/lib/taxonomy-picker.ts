import { DEFAULT_TAG_GROUPS } from '@bookorbit/types'

/** Tags under one heading in the pickers. `name` is null for tags in no group. */
export interface PickerTagGroup {
  name: string | null
  tags: string[]
}

/** Lower case with single spaces, the way the server matches list words. */
export function pickerKey(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function byName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' })
}

const STARTING_ORDER = new Map<string, number>(DEFAULT_TAG_GROUPS.map((name, index) => [name.toLowerCase(), index]))

/** Starting groups in their own order, then any others A to Z. */
export function compareGroups(a: string, b: string): number {
  const ai = STARTING_ORDER.get(a.toLowerCase())
  const bi = STARTING_ORDER.get(b.toLowerCase())
  if (ai !== undefined && bi !== undefined) return ai - bi
  if (ai !== undefined) return -1
  if (bi !== undefined) return 1
  return byName(a, b)
}

/** The tags under their headings, each A to Z, with ungrouped tags last. Empty groups are left out. */
export function groupTags(tags: readonly string[], tagGroups: Readonly<Record<string, string>>): PickerTagGroup[] {
  const byGroup = new Map<string, string[]>()
  const loose: string[] = []
  for (const tag of tags) {
    const group = Object.hasOwn(tagGroups, tag) ? tagGroups[tag] : undefined
    if (!group) {
      loose.push(tag)
      continue
    }
    const bucket = byGroup.get(group)
    if (bucket) bucket.push(tag)
    else byGroup.set(group, [tag])
  }
  const groups: PickerTagGroup[] = [...byGroup.keys()].sort(compareGroups).map((name) => ({ name, tags: byGroup.get(name)!.sort(byName) }))
  if (loose.length > 0) groups.push({ name: null, tags: loose.sort(byName) })
  return groups
}

/** Every group name in use plus the starting ones, in picker order, for choosing a tag's heading. */
export function groupChoices(tagGroups: Readonly<Record<string, string>>): string[] {
  const names = new Map<string, string>()
  for (const name of [...DEFAULT_TAG_GROUPS, ...Object.values(tagGroups)]) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name)
  return [...names.values()].sort(compareGroups)
}

export function matchesQuery(word: string, query: string): boolean {
  const needle = pickerKey(query)
  return !needle || pickerKey(word).includes(needle)
}

/** A to Z sections for the drawer, by first letter; anything that is not a letter goes under "#". */
export function letterSections(words: readonly string[]): { letter: string; words: string[] }[] {
  const sections = new Map<string, string[]>()
  for (const word of [...words].sort(byName)) {
    const first = word.trim().charAt(0).toLocaleUpperCase()
    const letter = /\p{L}/u.test(first) ? first : '#'
    const bucket = sections.get(letter)
    if (bucket) bucket.push(word)
    else sections.set(letter, [word])
  }
  return [...sections.entries()].map(([letter, list]) => ({ letter, words: list }))
}
