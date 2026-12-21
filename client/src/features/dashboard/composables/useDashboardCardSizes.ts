import { computed } from 'vue'

import type { DashboardCardSizes } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/composables/useAuth'
import { normalizeCardSizes } from '../lib/widget-sizes'

/** Fork: the size the reader chose for each dashboard card, kept with their account. */
export function useDashboardCardSizes() {
  const { user } = useAuth()

  const sizes = computed<DashboardCardSizes>(() => normalizeCardSizes(user.value?.settings?.dashboardCardSizes))

  async function saveSizes(next: DashboardCardSizes): Promise<void> {
    const currentUser = user.value
    if (!currentUser) throw new Error('Sign in to save card sizes')
    const normalized = normalizeCardSizes(next)
    const response = await api('/api/v1/users/me/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { dashboardCardSizes: normalized } }),
    })
    if (!response.ok) throw new Error(`Failed to save card sizes: ${response.status}`)
    if (user.value?.id !== currentUser.id) return
    user.value = { ...user.value, settings: { ...user.value.settings, dashboardCardSizes: normalized } }
  }

  return { sizes, saveSizes }
}
