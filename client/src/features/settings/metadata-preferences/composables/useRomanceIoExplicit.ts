import { computed, ref, watch, type Ref } from 'vue'
import { ROMANCE_IO_PROVIDER_KEY } from '@bookorbit/types'
import type { RomanceIoExplicitLevel, RomanceIoExplicitStatus, SetRomanceIoExplicitLevelRequest } from '@bookorbit/types'
import { api } from '@/lib/api'

const PATH = '/api/v1/explicit-content/romance-io'

/**
 * Fork: the spice level Romance.io marks books explicit from, edited in that provider's sheet and
 * saved with it. `providerKey` is null while the sheet is closed, so each opening loads it afresh.
 */
export function useRomanceIoExplicit(providerKey: Ref<string | null>) {
  const status = ref<RomanceIoExplicitStatus | null>(null)
  const draft = ref<RomanceIoExplicitLevel | null>(null)
  const loadFailed = ref(false)
  const saveFailed = ref(false)
  const saving = ref(false)

  const shown = computed(() => providerKey.value === ROMANCE_IO_PROVIDER_KEY)
  const dirty = computed(() => shown.value && status.value !== null && draft.value !== status.value.fromLevel)

  function apply(next: RomanceIoExplicitStatus) {
    status.value = next
    draft.value = next.fromLevel
  }

  let opening = 0

  async function load() {
    const mine = opening
    try {
      const res = await api(PATH)
      if (!res.ok) throw new Error()
      const body = (await res.json()) as RomanceIoExplicitStatus
      if (mine === opening) apply(body)
    } catch {
      if (mine === opening) loadFailed.value = true
    }
  }

  watch(
    shown,
    (isShown) => {
      opening += 1
      status.value = null
      draft.value = null
      loadFailed.value = false
      saveFailed.value = false
      if (isShown) void load()
    },
    { immediate: true },
  )

  /** True when there is nothing left to save. */
  async function save(): Promise<boolean> {
    if (!dirty.value || draft.value === null) return true
    saving.value = true
    saveFailed.value = false
    try {
      const body: SetRomanceIoExplicitLevelRequest = { fromLevel: draft.value }
      const res = await api(PATH, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) throw new Error()
      apply((await res.json()) as RomanceIoExplicitStatus)
      return true
    } catch {
      saveFailed.value = true
      return false
    } finally {
      saving.value = false
    }
  }

  return { shown, status, draft, loadFailed, saveFailed, saving, dirty, save }
}
