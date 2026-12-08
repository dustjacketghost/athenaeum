import type { StoryGuideBuildReportResponse } from '@bookorbit/types'

import { api } from '@/lib/api'

/** Fork: which models built a book's story guide and what each cost. Throws when the server can't say. */
export async function getStoryGuideBuildReport(bookId: number, fileId: number | null, signal?: AbortSignal): Promise<StoryGuideBuildReportResponse> {
  const query = fileId === null ? '' : `?fileId=${fileId}`
  const response = await api(`/api/v1/books/${bookId}/story-guide/build-report${query}`, { signal })
  if (!response.ok) throw new Error(`build report ${response.status}`)
  return (await response.json()) as StoryGuideBuildReportResponse
}
