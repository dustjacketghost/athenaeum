import { computed, ref, watch } from 'vue'
import { Permission } from '@bookorbit/types'
import { useAuth } from '@/features/auth/composables/useAuth'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useStorygraphSettings } from './useStorygraphSettings'

const { settings, error, fetchSettings } = useStorygraphSettings()
const ready = ref(false)
/** Undefined while nothing has been asked, or the last answer failed. */
let loadedFor: number | null | undefined

async function load(id: number | null): Promise<void> {
  if (id === loadedFor) return
  if (loadedFor !== undefined) settings.value = null
  loadedFor = id
  ready.value = id === null
  if (id === null) return
  await fetchSettings()
  if (loadedFor !== id) return
  ready.value = true
  if (error.value) loadedFor = undefined
}

/** Fork: whether this person has a StoryGraph account connected, asked once for the whole app. */
export function useStorygraphConnected() {
  const { user } = useAuth()
  const { hasPermission } = usePermissions()
  const userId = computed(() => (user.value && hasPermission(Permission.StorygraphSync) ? user.value.id : null))
  watch(userId, (id) => void load(id), { immediate: true })

  const connected = computed(() => userId.value !== null && settings.value?.cookiesConfigured === true)
  return { connected, ready }
}
