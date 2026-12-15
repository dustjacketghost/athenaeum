import { computed, ref } from 'vue'
import type {
  TaxonomyDecisionResult,
  TaxonomyListKind,
  TaxonomyListsOverview,
  TaxonomyListWord,
  TaxonomyTranslation,
  TaxonomyTranslationAction,
  TaxonomyWaitingBook,
  TaxonomyWaitingDecision,
  TaxonomyWaitingList,
} from '@bookorbit/types'
import { api } from '@/lib/api'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'

const BASE = '/api/v1/taxonomy-lists'
const JSON_HEADERS = { 'Content-Type': 'application/json' }

/** The server's reason for a refused change, so the page can show it. */
export type TaxonomyResult<T> = { ok: true; value: T } | { ok: false; message: string | null }

async function send<T>(path: string, init: RequestInit = {}): Promise<TaxonomyResult<T>> {
  try {
    const res = await api(`${BASE}${path}`, init)
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: unknown } | null
      return { ok: false, message: typeof body?.message === 'string' ? body.message : null }
    }
    const value = res.status === 204 ? (undefined as T) : ((await res.json().catch(() => undefined)) as T)
    return { ok: true, value }
  } catch {
    return { ok: false, message: null }
  }
}

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
}

/** Fork. The approved genre and tag lists, their translations and the words waiting for a decision. */
export function useTaxonomyLists() {
  const { load: loadPolicy } = useGenrePolicy()
  const reloadPolicy = () => loadPolicy({ fresh: true })
  // The waiting words span every library, so the server shows them to superusers only.
  const { isSuperuser: canDecide } = usePermissions()
  const enabled = ref(false)
  const words = ref<TaxonomyListWord[]>([])
  const translations = ref<TaxonomyTranslation[]>([])
  const ageGroups = ref<string[]>([])
  const waiting = ref<TaxonomyWaitingList>({ words: [], total: 0 })
  const loaded = ref(false)
  /** The lists overview has been read, so `enabled` is the server's answer and not the default. */
  const overviewLoaded = ref(false)
  const loadFailed = ref(false)
  let generation = 0
  let waitingRequest = 0
  /** Goes up whenever the lists or translations change, so an earlier tidy check can be set aside. */
  const listChanges = ref(0)

  const genres = computed(() => words.value.filter((word) => word.kind === 'genre').sort(byName))
  const tags = computed(() => words.value.filter((word) => word.kind === 'tag').sort(byName))
  /** Every word a translation may point at, in list spelling. */
  const targetNames = computed(() => [...ageGroups.value, ...genres.value.map((word) => word.name), ...tags.value.map((word) => word.name)])

  /** `waiting: false` skips the waiting words, for editors that only need the lists. */
  async function load(options: { waiting?: boolean } = {}): Promise<void> {
    const withWaiting = options.waiting !== false && canDecide.value
    const started = ++generation
    const waitingStarted = ++waitingRequest
    loadFailed.value = false
    const emptyQueue: TaxonomyResult<TaxonomyWaitingList> = { ok: true, value: { words: [], total: 0 } }
    const [overview, queue] = await Promise.all([
      send<TaxonomyListsOverview>(''),
      withWaiting ? send<TaxonomyWaitingList>('/waiting') : Promise.resolve(emptyQueue),
    ])
    if (started !== generation) return
    if (overview.ok) {
      overviewLoaded.value = true
      enabled.value = overview.value.enabled
      words.value = overview.value.words
      translations.value = overview.value.translations
      ageGroups.value = overview.value.ageGroups
    } else {
      overviewLoaded.value = false
    }
    if (!overview.ok || !queue.ok) {
      loadFailed.value = true
      loaded.value = true
      return
    }
    if (withWaiting && waitingStarted === waitingRequest) waiting.value = queue.value
    loaded.value = true
  }

  async function loadWaiting(): Promise<void> {
    if (!canDecide.value) return
    const started = ++waitingRequest
    const queue = await send<TaxonomyWaitingList>('/waiting')
    if (queue.ok && started === waitingRequest) waiting.value = queue.value
  }

  async function afterListChange(): Promise<void> {
    generation += 1
    listChanges.value += 1
    await reloadPolicy()
  }

  async function setEnabled(next: boolean): Promise<boolean> {
    const result = await send<{ enabled: boolean }>('/enabled', { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ enabled: next }) })
    if (!result.ok) return false
    enabled.value = result.value.enabled
    await afterListChange()
    return true
  }

  async function addWord(name: string, kind: TaxonomyListKind, group: string | null = null): Promise<TaxonomyResult<TaxonomyListWord>> {
    const body = group ? { name, kind, group } : { name, kind }
    const result = await send<TaxonomyListWord>('/words', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) })
    if (result.ok) {
      words.value = [...words.value, result.value]
      await afterListChange()
    }
    return result
  }

  async function updateWord(
    id: number,
    changes: { name?: string; kind?: TaxonomyListKind; group?: string | null },
  ): Promise<TaxonomyResult<TaxonomyListWord>> {
    const before = words.value.find((word) => word.id === id)
    const result = await send<TaxonomyListWord>(`/words/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(changes) })
    if (result.ok) {
      words.value = words.value.map((word) => (word.id === id ? result.value : word))
      if (before && before.name !== result.value.name) {
        translations.value = translations.value.map((row) => ({
          ...row,
          targets: row.targets.map((target) => (target === before.name ? result.value.name : target)),
        }))
      }
      await afterListChange()
    }
    return result
  }

  async function removeWord(id: number): Promise<TaxonomyResult<void>> {
    const result = await send<void>(`/words/${id}`, { method: 'DELETE' })
    if (!result.ok) return result
    words.value = words.value.filter((word) => word.id !== id)
    await afterListChange()
    return result
  }

  async function saveTranslation(word: string, action: TaxonomyTranslationAction, targets: string[]): Promise<TaxonomyResult<TaxonomyTranslation>> {
    const result = await send<TaxonomyTranslation>('/translations', {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({ word, action, targets }),
    })
    if (result.ok) {
      translations.value = [...translations.value.filter((row) => row.id !== result.value.id), result.value]
      generation += 1
      listChanges.value += 1
    }
    return result
  }

  async function removeTranslation(id: number): Promise<boolean> {
    const result = await send<void>(`/translations/${id}`, { method: 'DELETE' })
    if (!result.ok) return false
    translations.value = translations.value.filter((row) => row.id !== id)
    generation += 1
    listChanges.value += 1
    return true
  }

  async function waitingBooks(wordKey: string): Promise<TaxonomyWaitingBook[] | null> {
    const result = await send<TaxonomyWaitingBook[]>(`/waiting/${encodeURIComponent(wordKey)}/books`)
    return result.ok ? result.value : null
  }

  async function decide(wordKey: string, decision: TaxonomyWaitingDecision): Promise<TaxonomyResult<TaxonomyDecisionResult>> {
    const result = await send<TaxonomyDecisionResult>(`/waiting/${encodeURIComponent(wordKey)}/decision`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(decision),
    })
    if (result.ok) {
      if (decision.action !== 'skip') listChanges.value += 1
      await load()
      await reloadPolicy()
    } else {
      await loadWaiting()
    }
    return result
  }

  return {
    enabled,
    words,
    genres,
    tags,
    translations,
    ageGroups,
    targetNames,
    waiting,
    canDecide,
    listChanges,
    loaded,
    overviewLoaded,
    loadFailed,
    load,
    loadWaiting,
    setEnabled,
    addWord,
    updateWord,
    removeWord,
    saveTranslation,
    removeTranslation,
    waitingBooks,
    decide,
  }
}
