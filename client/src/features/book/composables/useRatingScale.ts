import { ref, watch } from 'vue'
import type { RatingScale } from '@bookorbit/types'
import { useAuth } from '@/features/auth/composables/useAuth'
import { api } from '@/lib/api'
import { currentCawpileEnabled } from '../lib/cawpile-card-score'
import { currentRatingScale, useCurrentRatingScale } from '../lib/rating-scale'

const saving = ref(false)
let syncing = false

/** Keeps `currentRatingScale` and `currentCawpileEnabled` in step with the signed-in reader's settings. Call once at app start. */
export function syncRatingScale() {
  if (syncing) return
  syncing = true
  const { user } = useAuth()
  watch(
    () => user.value?.settings?.ratingScale,
    (value) => {
      currentRatingScale.value = value === 'ten' ? 'ten' : 'five'
    },
    { immediate: true },
  )
  watch(
    () => user.value?.settings?.cawpileRatings === true,
    (value) => {
      currentCawpileEnabled.value = value
    },
    { immediate: true },
  )
}

export function useRatingScale() {
  const { user } = useAuth()
  const { scale, max, format } = useCurrentRatingScale()

  async function setScale(next: RatingScale): Promise<boolean> {
    if (!user.value || saving.value) return false
    if (scale.value === next) return true
    const userId = user.value.id
    saving.value = true
    try {
      const response = await api('/api/v1/users/me/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { ratingScale: next } }),
      })
      if (!response.ok || user.value?.id !== userId) return false
      user.value = { ...user.value, settings: { ...user.value.settings, ratingScale: next } }
      currentRatingScale.value = next
      return true
    } catch {
      return false
    } finally {
      saving.value = false
    }
  }

  return { scale, max, saving, format, setScale }
}
