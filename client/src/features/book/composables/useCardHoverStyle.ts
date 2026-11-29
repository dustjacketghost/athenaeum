import { computed, ref, watch } from 'vue'
import type { CardHoverStyle } from '@bookorbit/types'
import { useAuth } from '@/features/auth/composables/useAuth'
import { api } from '@/lib/api'
import { currentCardHoverStyle, toCardHoverStyle } from '../lib/card-hover-style'

const saving = ref(false)
let syncing = false

/** Keeps `currentCardHoverStyle` in step with the signed-in reader's settings. Call once at app start. */
export function syncCardHoverStyle() {
  if (syncing) return
  syncing = true
  const { user } = useAuth()
  watch(
    () => user.value?.settings?.cardHoverStyle,
    (value) => {
      currentCardHoverStyle.value = toCardHoverStyle(value)
    },
    { immediate: true },
  )
}

export function useCardHoverStyle() {
  const { user } = useAuth()
  const style = computed(() => currentCardHoverStyle.value)

  async function setStyle(next: CardHoverStyle): Promise<boolean> {
    if (!user.value || saving.value) return false
    if (style.value === next) return true
    const userId = user.value.id
    saving.value = true
    try {
      const response = await api('/api/v1/users/me/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { cardHoverStyle: next } }),
      })
      if (!response.ok || user.value?.id !== userId) return false
      user.value = { ...user.value, settings: { ...user.value.settings, cardHoverStyle: next } }
      currentCardHoverStyle.value = next
      return true
    } catch {
      return false
    } finally {
      saving.value = false
    }
  }

  return { style, saving, setStyle }
}
