import type { StoryGuideHubLookup } from '@bookorbit/types'

import { api } from '@/lib/api'

/** Fork: what BookOrbit Guides has for a book, asked before a story guide is built. */
export async function getStoryGuideHubLookup(bookId: number, signal?: AbortSignal): Promise<StoryGuideHubLookup | null> {
  const response = await api(`/api/v1/books/${bookId}/story-guide/hub-lookup`, { signal })
  if (!response.ok) return null
  return (await response.json()) as StoryGuideHubLookup
}
