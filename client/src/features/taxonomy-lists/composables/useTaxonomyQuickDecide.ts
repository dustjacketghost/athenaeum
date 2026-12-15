import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Permission, type TaxonomyListKind, type TaxonomyTranslation } from '@bookorbit/types'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'
import { useTaxonomyLists } from './useTaxonomyLists'

/** Which box a word sits in, or which list a word belongs to. Age groups ride in the genres box. */
export type TaxonomyField = TaxonomyListKind
export type TaxonomyWordKind = TaxonomyListKind | 'age'

export type TaxonomyQuickDecision = { action: 'genre' } | { action: 'tag' } | { action: 'same'; targets: string[] } | { action: 'drop' }

export type TaxonomyWordStatus = { state: 'listed' } | { state: 'translated'; translation: TaxonomyTranslation } | { state: 'unknown' }

export interface TaxonomyTarget {
  name: string
  kind: TaxonomyWordKind
}

/** A typed word the field turned away, and what the lists say about it. */
export type TaxonomyTypedWord = { word: string; field: TaxonomyField } & ({ state: 'unknown' } | { state: 'pick'; targets: string[] })

/** Same normalisation the server's lists use: lower case, single spaces. */
function wordKey(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Fork. Lets a genre and tag editor decide a word that is not on the approved lists without leaving
 * the page: add it to a list, translate it, or leave it out. The decision is saved to the lists at
 * once, applied to the two boxes, and can be undone from the toast. Only active for people who can
 * edit the lists while the lists are switched on.
 */
export function useTaxonomyQuickDecide(genres: Ref<string[]>, tags: Ref<string[]>) {
  const { t } = useI18n()
  const { hasPermission } = usePermissions()
  const { policy, load: loadPolicy } = useGenrePolicy()
  const lists = useTaxonomyLists()

  const canManage = computed(() => hasPermission(Permission.ManageMetadataConfig))
  const active = computed(() => canManage.value && policy.value.fromLists === true && lists.loaded.value && !lists.loadFailed.value)
  const busy = ref(false)
  const typed = ref<TaxonomyTypedWord | null>(null)

  const listed = computed(() => {
    const map = new Map<string, TaxonomyTarget>()
    for (const name of lists.ageGroups.value) map.set(wordKey(name), { name, kind: 'age' })
    for (const word of lists.words.value) map.set(wordKey(word.name), { name: word.name, kind: word.kind })
    return map
  })
  const translated = computed(() => new Map(lists.translations.value.map((row) => [wordKey(row.word), row])))
  const targets = computed<TaxonomyTarget[]>(() => [
    ...lists.ageGroups.value.map((name) => ({ name, kind: 'age' as const })),
    ...lists.genres.value.map((word) => ({ name: word.name, kind: 'genre' as const })),
    ...lists.tags.value.map((word) => ({ name: word.name, kind: 'tag' as const })),
  ])

  async function load(): Promise<void> {
    if (!canManage.value) return
    await loadPolicy()
    if (policy.value.fromLists === true) await lists.load({ waiting: false })
  }

  function status(word: string): TaxonomyWordStatus {
    if (!active.value) return { state: 'listed' }
    const key = wordKey(word)
    if (listed.value.has(key)) return { state: 'listed' }
    const translation = translated.value.get(key)
    return translation ? { state: 'translated', translation } : { state: 'unknown' }
  }

  function boxFor(kind: TaxonomyWordKind): Ref<string[]> {
    return kind === 'tag' ? tags : genres
  }

  /** Swaps `word` out of both boxes for `names`, keeping its place when it stays in the same box. */
  function place(word: string, names: TaxonomyTarget[]): string[] {
    const key = wordKey(word)
    const added: string[] = []
    for (const box of [genres, tags]) {
      if (box.value.some((entry) => wordKey(entry) === key)) box.value = box.value.filter((entry) => wordKey(entry) !== key)
    }
    for (const target of names) {
      const box = boxFor(target.kind)
      if (box.value.some((entry) => wordKey(entry) === wordKey(target.name))) continue
      box.value = [...box.value, target.name]
      added.push(target.name)
    }
    return added
  }

  /** Puts the word back where it was and takes away only what the decision added. */
  function restore(word: string, field: TaxonomyField, index: number, added: string[]): void {
    const addedKeys = new Set(added.map(wordKey))
    for (const box of [genres, tags]) {
      if (box.value.some((entry) => addedKeys.has(wordKey(entry)))) box.value = box.value.filter((entry) => !addedKeys.has(wordKey(entry)))
    }
    if (index < 0) return
    const box = boxFor(field)
    if (box.value.some((entry) => wordKey(entry) === wordKey(word))) return
    const next = [...box.value]
    next.splice(Math.min(index, next.length), 0, word)
    box.value = next
  }

  function targetsFor(names: readonly string[]): TaxonomyTarget[] {
    return names.map((name) => listed.value.get(wordKey(name)) ?? { name, kind: 'genre' as const })
  }

  function joined(names: readonly string[]): string {
    return names.join(' + ')
  }

  /**
   * Saves the decision to the lists and applies it to the boxes. `field` is the box the word is in,
   * or was typed into when it never made it in.
   */
  async function decide(word: string, field: TaxonomyField, decision: TaxonomyQuickDecision): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    try {
      const index = boxFor(field).value.findIndex((entry) => wordKey(entry) === wordKey(word))
      let undo: () => Promise<boolean>
      let message: string
      let names: TaxonomyTarget[]
      if (decision.action === 'genre' || decision.action === 'tag') {
        const result = await lists.addWord(word, decision.action)
        if (!result.ok) return failed(result.message)
        const id = result.value.id
        undo = async () => (await lists.removeWord(id)).ok
        names = [{ name: result.value.name, kind: decision.action }]
        message = t(`taxonomyLists.quick.done.${decision.action}`, { word: result.value.name })
      } else {
        const action = decision.action
        const result = await lists.saveTranslation(word, action, action === 'same' ? decision.targets : [])
        if (!result.ok) return failed(result.message)
        const id = result.value.id
        undo = () => lists.removeTranslation(id)
        names = targetsFor(result.value.targets)
        message =
          action === 'same'
            ? t('taxonomyLists.quick.done.same', { word, targets: joined(result.value.targets) })
            : t('taxonomyLists.quick.done.drop', { word })
      }
      const added = place(word, names)
      if (typed.value && wordKey(typed.value.word) === wordKey(word)) typed.value = null
      toast.success(message, { action: { label: t('common.undo'), onClick: () => void undoDecision(undo, word, field, index, added) } })
      return true
    } finally {
      busy.value = false
    }
  }

  async function undoDecision(undo: () => Promise<boolean>, word: string, field: TaxonomyField, index: number, added: string[]): Promise<void> {
    if (!(await undo())) {
      toast.error(t('taxonomyLists.quick.undoFailed'))
      return
    }
    restore(word, field, index, added)
  }

  function failed(message: string | null): false {
    toast.error(message ?? t('taxonomyLists.quick.failed'))
    return false
  }

  /**
   * A typed word the box refused. Words the lists already know are put where the lists send them;
   * a new word is held in `typed` so the editor can offer the choices.
   */
  function handleRejected(word: string, field: TaxonomyField): void {
    if (!active.value) return
    const key = wordKey(word)
    const known = listed.value.get(key)
    if (known) {
      place(word, [known])
      if (known.kind === 'age') toast.info(t('taxonomyLists.quick.ageGroup', { word: known.name }))
      else if (known.kind !== field)
        toast.info(t(known.kind === 'tag' ? 'taxonomyLists.quick.movedToTags' : 'taxonomyLists.quick.movedToGenres', { word: known.name }))
      return
    }
    const translation = translated.value.get(key)
    if (translation?.action === 'same') {
      place(word, targetsFor(translation.targets))
      toast.info(t('taxonomyLists.quick.autoTranslated', { word, targets: joined(translation.targets) }))
    } else if (translation?.action === 'drop') {
      toast.info(t('taxonomyLists.quick.autoDropped', { word }))
    } else if (translation?.action === 'pick') {
      typed.value = { word, field, state: 'pick', targets: [...translation.targets] }
    } else {
      typed.value = { word, field, state: 'unknown' }
    }
  }

  /** Adds one of a 'pick' word's choices to this book only; the lists stay as they are. */
  function choosePick(name: string): void {
    const pending = typed.value
    if (pending?.state !== 'pick') return
    place(pending.word, targetsFor([name]))
    typed.value = null
  }

  function dismissTyped(): void {
    typed.value = null
  }

  return { canManage, active, busy, typed, targets, load, status, decide, handleRejected, choosePick, dismissTyped }
}
