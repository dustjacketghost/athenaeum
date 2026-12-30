import type { BrowseEntitiesParams, BrowseEntitiesResponse } from '@bookorbit/types'

import { api } from '@/lib/api'

export async function browsePublishers(params: BrowseEntitiesParams): Promise<BrowseEntitiesResponse> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value))
  }
  const res = await api(`/api/v1/entity-manager/publisher/browse?${query}`)
  if (!res.ok) throw new Error('Failed to browse publishers')
  return res.json()
}
