import { computed, ref } from 'vue'
import type { AgeGroup } from '@bookorbit/types'
import { api } from '@/lib/api'

/** The colour slots age groups take, in list order: the list repeats them past four. */
export const AGE_GROUP_TINTS = 4

const groups = ref<AgeGroup[]>([])
const loaded = ref(false)
let pending: Promise<void> | null = null
/** Bumped whenever a newer list is published, so an older request still on its way is dropped. */
let generation = 0

async function load(): Promise<void> {
  const started = generation
  try {
    const res = await api('/api/v1/age-groups')
    if (!res.ok) return
    const next = ((await res.json()) as AgeGroup[]).slice().sort((a, b) => a.position - b.position || a.id - b.id)
    if (started !== generation) return
    groups.value = next
    loaded.value = true
  } catch {
    // The badges stay hidden until a later page loads the list.
  }
}

/**
 * Fork. The server's age groups, loaded once and shared by every badge, picker and filter. Call
 * `refresh` after changing the list.
 */
export function useAgeGroups() {
  function ensureLoaded(): Promise<void> {
    if (loaded.value) return Promise.resolve()
    pending ??= load().finally(() => {
      pending = null
    })
    return pending
  }

  async function refresh(): Promise<void> {
    loaded.value = false
    await ensureLoaded()
  }

  const byId = computed(() => new Map(groups.value.map((group) => [group.id, group])))

  /** The age group with this name, any case, or null. */
  function idOf(name: string): number | null {
    const key = name.trim().toLowerCase()
    return groups.value.find((group) => group.name.toLowerCase() === key)?.id ?? null
  }

  /** Which colour slot an age group wears: its place in the list. */
  function tintOf(id: number): number {
    const index = groups.value.findIndex((group) => group.id === id)
    return index < 0 ? 0 : index % AGE_GROUP_TINTS
  }

  function setGroups(next: AgeGroup[]) {
    generation += 1
    groups.value = next.slice().sort((a, b) => a.position - b.position || a.id - b.id)
    loaded.value = true
  }

  return { ageGroups: computed(() => groups.value), loaded: computed(() => loaded.value), byId, idOf, ensureLoaded, refresh, tintOf, setGroups }
}
