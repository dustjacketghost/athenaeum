import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { TaxonomyListKind, TaxonomyListWord } from '@bookorbit/types'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'
import { byName, groupChoices, groupTags, matchesQuery, pickerKey, type PickerTagGroup } from '../lib/taxonomy-picker'
import { useTaxonomyQuickDecide, type TaxonomyQuickDecideOptions } from './useTaxonomyQuickDecide'

export interface TaxonomyPickerOptions extends TaxonomyQuickDecideOptions {
  genresLocked?: () => boolean
  tagsLocked?: () => boolean
}

/** A word in one of the boxes that is not on the lists. */
export interface OffListWord {
  word: string
  field: TaxonomyListKind
}

/**
 * Fork. State shared by the genre and tag pickers: the list words to tick, the book's choices, and,
 * for people who manage the lists, adding, renaming, regrouping and removing list words in place.
 */
export function useTaxonomyPicker(genres: Ref<string[]>, tags: Ref<string[]>, options: TaxonomyPickerOptions = {}) {
  const { t } = useI18n()
  const { policy, load: loadPolicy } = useGenrePolicy()
  const quick = useTaxonomyQuickDecide(genres, tags, {
    ...options,
    boxesLocked: () => options.genresLocked?.() === true || options.tagsLocked?.() === true,
  })
  const lists = quick.lists

  const query = ref('')
  const editing = ref(false)
  const saving = ref(false)

  const available = computed(() => policy.value.fromLists === true)
  const genreWords = computed(() => [...policy.value.genres].sort(byName))
  const tagWords = computed(() => [...(policy.value.tags ?? [])].sort(byName))
  const tagGroups = computed(() => policy.value.tagGroups ?? {})
  const groupNames = computed(() => groupChoices(tagGroups.value))

  const shownGenres = computed(() => genreWords.value.filter((word) => matchesQuery(word, query.value)))
  const shownTags = computed(() => tagWords.value.filter((word) => matchesQuery(word, query.value)))
  const shownGroups = computed<PickerTagGroup[]>(() => groupTags(shownTags.value, tagGroups.value))

  const genreKeys = computed(() => new Set(genres.value.map(pickerKey)))
  const tagKeys = computed(() => new Set(tags.value.map(pickerKey)))
  const listKeys = computed(() => new Set([...genreWords.value, ...tagWords.value].map(pickerKey)))

  /** Words in the boxes that the lists do not hold, each in the box it sits in. */
  const offList = computed<OffListWord[]>(() => [
    ...genres.value.filter((word) => !listKeys.value.has(pickerKey(word))).map((word) => ({ word, field: 'genre' as const })),
    ...tags.value.filter((word) => !listKeys.value.has(pickerKey(word))).map((word) => ({ word, field: 'tag' as const })),
  ])

  const canManage = computed(() => quick.canManage.value && available.value)
  /** The typed search when no list word has that exact name, so it can be added. */
  const newWord = computed(() => {
    const name = query.value.trim().replace(/\s+/g, ' ')
    return name && !listKeys.value.has(pickerKey(name)) ? name : null
  })

  function box(kind: TaxonomyListKind): Ref<string[]> {
    return kind === 'genre' ? genres : tags
  }

  function locked(kind: TaxonomyListKind): boolean {
    return (kind === 'genre' ? options.genresLocked?.() : options.tagsLocked?.()) === true
  }

  function isOn(word: string, kind: TaxonomyListKind): boolean {
    return (kind === 'genre' ? genreKeys : tagKeys).value.has(pickerKey(word))
  }

  function toggle(word: string, kind: TaxonomyListKind): void {
    if (locked(kind)) return
    const target = box(kind)
    const key = pickerKey(word)
    target.value = isOn(word, kind) ? target.value.filter((entry) => pickerKey(entry) !== key) : [...target.value, word]
  }

  function removeFromBook(word: string, field: TaxonomyListKind): void {
    if (locked(field)) return
    const key = pickerKey(word)
    box(field).value = box(field).value.filter((entry) => pickerKey(entry) !== key)
  }

  function setQuery(value: string): void {
    query.value = value
  }

  function setEditing(value: boolean): void {
    editing.value = value
  }

  async function load(): Promise<void> {
    await loadPolicy()
    await quick.load()
  }

  function findWord(name: string): TaxonomyListWord | undefined {
    const key = pickerKey(name)
    return lists.words.value.find((word) => pickerKey(word.name) === key)
  }

  function kindOf(name: string): TaxonomyListKind {
    return tagWords.value.some((word) => pickerKey(word) === pickerKey(name)) ? 'tag' : 'genre'
  }

  function groupOf(name: string): string | null {
    return tagGroups.value[name] ?? null
  }

  async function run<T>(work: () => Promise<{ ok: true; value: T } | { ok: false; message: string | null }>): Promise<T | null> {
    if (saving.value) return null
    saving.value = true
    try {
      const result = await work()
      if (result.ok) return result.value
      toast.error(result.message ?? t('taxonomyLists.picker.saveFailed'))
      return null
    } finally {
      saving.value = false
    }
  }

  /** Adds a word to a list; `onBook` also ticks it for this book. */
  async function addListWord(name: string, kind: TaxonomyListKind, group: string | null = null, onBook = false): Promise<boolean> {
    const added = await run(() => lists.addWord(name, kind, kind === 'tag' ? group : null))
    if (!added) return false
    if (onBook && !locked(kind) && !isOn(added.name, kind)) box(kind).value = [...box(kind).value, added.name]
    if (query.value.trim() && pickerKey(query.value) === pickerKey(added.name)) query.value = ''
    toast.success(t(`taxonomyLists.quick.done.${kind}`, { word: added.name }))
    return true
  }

  /** Swaps a word for its new spelling or list in this book's boxes, keeping its place. */
  function followChange(before: string, after: TaxonomyListWord): void {
    const key = pickerKey(before)
    for (const kind of ['genre', 'tag'] as const) {
      const target = box(kind)
      const index = target.value.findIndex((entry) => pickerKey(entry) === key)
      if (index < 0) continue
      if (locked(kind)) continue
      if (kind === after.kind) {
        const next = [...target.value]
        next[index] = after.name
        target.value = next
      } else if (!locked(after.kind)) {
        target.value = target.value.filter((_, at) => at !== index)
        if (!isOn(after.name, after.kind)) box(after.kind).value = [...box(after.kind).value, after.name]
      }
    }
  }

  async function updateListWord(name: string, changes: { name?: string; kind?: TaxonomyListKind; group?: string | null }): Promise<boolean> {
    const word = findWord(name)
    if (!word) {
      toast.error(t('taxonomyLists.picker.saveFailed'))
      return false
    }
    const updated = await run(() => lists.updateWord(word.id, changes))
    if (!updated) return false
    if (changes.name !== undefined || changes.kind !== undefined) followChange(name, updated)
    return true
  }

  /** Takes a word off its list. Books keep it; this one shows it as not on the lists. */
  async function removeListWord(name: string): Promise<boolean> {
    const word = findWord(name)
    if (!word) return false
    const removed = await run(() => lists.removeWord(word.id))
    if (removed === null) return false
    toast.success(t('taxonomyLists.picker.removed', { word: word.name }))
    return true
  }

  return {
    available,
    query,
    editing,
    saving,
    genreWords,
    tagWords,
    tagGroups,
    groupNames,
    shownGenres,
    shownTags,
    shownGroups,
    offList,
    canManage,
    newWord,
    quick,
    load,
    setQuery,
    setEditing,
    locked,
    isOn,
    toggle,
    removeFromBook,
    kindOf,
    groupOf,
    addListWord,
    updateListWord,
    removeListWord,
  }
}

export type TaxonomyPickerState = ReturnType<typeof useTaxonomyPicker>
