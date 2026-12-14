import { computed, ref, watch, type Ref } from 'vue'
import type { UpdateUserAgeGroupLimitRequest, UserAgeGroupLimit } from '@bookorbit/types'
import { api } from '@/lib/api'

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((id) => set.has(id))
}

/** Fork. One person's age group limit on their admin page: which age groups stay hidden from them. */
export function useUserAgeGroupLimit(userId: Ref<number | undefined>) {
  const limit = ref<UserAgeGroupLimit | null>(null)
  const hidden = ref<number[]>([])
  const hideUnassigned = ref(false)
  const loading = ref(false)
  const saving = ref(false)
  const loadFailed = ref(false)
  const saveFailed = ref(false)

  function apply(next: UserAgeGroupLimit) {
    limit.value = next
    hidden.value = [...next.hiddenAgeGroupIds]
    hideUnassigned.value = next.hideUnassigned
  }

  async function load(id: number) {
    loading.value = true
    loadFailed.value = false
    try {
      const res = await api(`/api/v1/users/${id}/age-group-limit`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      apply((await res.json()) as UserAgeGroupLimit)
    } catch {
      loadFailed.value = true
    } finally {
      loading.value = false
    }
  }

  watch(
    userId,
    (id) => {
      limit.value = null
      if (id !== undefined) void load(id)
    },
    { immediate: true },
  )

  const dirty = computed(() => {
    const saved = limit.value
    if (!saved) return false
    return saved.hideUnassigned !== hideUnassigned.value || !sameIds(saved.hiddenAgeGroupIds, hidden.value)
  })

  function canSee(ageGroupId: number): boolean {
    return !hidden.value.includes(ageGroupId)
  }

  function toggle(ageGroupId: number) {
    hidden.value = canSee(ageGroupId) ? [...hidden.value, ageGroupId] : hidden.value.filter((id) => id !== ageGroupId)
    saveFailed.value = false
  }

  function toggleUnassigned() {
    hideUnassigned.value = !hideUnassigned.value
    saveFailed.value = false
  }

  async function save(): Promise<boolean> {
    const id = userId.value
    if (id === undefined || !dirty.value) return false
    saving.value = true
    saveFailed.value = false
    try {
      const body: UpdateUserAgeGroupLimitRequest = { hiddenAgeGroupIds: [...hidden.value], hideUnassigned: hideUnassigned.value }
      const res = await api(`/api/v1/users/${id}/age-group-limit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      apply((await res.json()) as UserAgeGroupLimit)
      return true
    } catch {
      saveFailed.value = true
      return false
    } finally {
      saving.value = false
    }
  }

  return { limit, hideUnassigned, loading, saving, loadFailed, saveFailed, dirty, canSee, toggle, toggleUnassigned, save }
}
