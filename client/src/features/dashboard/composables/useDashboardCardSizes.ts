import { computed } from 'vue'

import { WIDGET_TYPES, type DashboardCardSizes, type WidgetType } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/composables/useAuth'
import { CARD_SPAN, MAX_CARD_SPAN, MIN_CARD_SPAN } from '../lib/widget-rows'

const KNOWN = new Set<unknown>(WIDGET_TYPES)

/** Fork: saved sizes this dashboard can use. Standard sizes are left out, so a card at its default has no entry. */
export function normalizeCardSizes(raw: unknown): DashboardCardSizes {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const sizes: DashboardCardSizes = {}
  for (const [type, span] of Object.entries(raw as Record<string, unknown>)) {
    if (!KNOWN.has(type) || typeof span !== 'number' || !Number.isInteger(span)) continue
    const clamped = Math.min(MAX_CARD_SPAN, Math.max(MIN_CARD_SPAN, span))
    if (clamped !== CARD_SPAN) sizes[type as WidgetType] = clamped
  }
  return sizes
}

/** Fork: whether two sets of sizes give every card the same width, whatever order their keys are in. */
export function sameCardSizes(a: DashboardCardSizes, b: DashboardCardSizes): boolean {
  const left = normalizeCardSizes(a)
  const right = normalizeCardSizes(b)
  const types = Object.keys(left) as WidgetType[]
  return types.length === Object.keys(right).length && types.every((type) => left[type] === right[type])
}

/** Fork: the span of `type` in `sizes`. Cards with no saved size, such as the first steps, are standard. */
export function spanIn(sizes: DashboardCardSizes, type: string): number {
  return sizes[type as WidgetType] ?? CARD_SPAN
}

/** Fork: how wide the reader made each dashboard card, kept with their account. */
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
