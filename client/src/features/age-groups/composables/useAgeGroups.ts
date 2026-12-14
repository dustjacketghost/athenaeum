import { computed, ref } from 'vue'
import type { AgeGroup } from '@bookorbit/types'
import { api } from '@/lib/api'

/** The colour slots age groups take, in list order: the list repeats them past four. */
export const AGE_GROUP_TINTS = 4

const groups = ref<AgeGroup[]>([])
const loaded = ref(false)
let pending: Promise<void> | null = null

async function load(): Promise<void> {
  try {
    const res = await api('/api/v1/age-groups')
    if (!res.ok) return
    groups.value = ((await res.json()) as AgeGroup[]).slice().sort((a, b) => a.position - b.position || a.id - b.id)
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

  /** Which colour slot an age group wears: its place in the list. */
  function tintOf(id: number): number {
    const index = groups.value.findIndex((group) => group.id === id)
    return index < 0 ? 0 : index % AGE_GROUP_TINTS
  }

  function setGroups(next: AgeGroup[]) {
    groups.value = next.slice().sort((a, b) => a.position - b.position || a.id - b.id)
    loaded.value = true
  }

  return { ageGroups: computed(() => groups.value), loaded: computed(() => loaded.value), byId, ensureLoaded, refresh, tintOf, setGroups }
}
