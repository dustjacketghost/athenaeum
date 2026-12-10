import type { SeriesRecapResponse, SeriesStorySoFar, StoryGuideWebContent, StoryRecap } from '@bookorbit/types'

import { api } from '@/lib/api'
import { apiError, jsonBody } from '@/lib/api-json'

/** Fork: the earlier books of the series this book is in, with any recaps written for them. */
export async function getSeriesRecap(bookId: number): Promise<SeriesRecapResponse> {
  const response = await api(`/api/v1/books/${bookId}/series-recap`)
  if (!response.ok) throw await apiError(response, 'book.detail.story.recap.failed.load')
  return (await response.json()) as SeriesRecapResponse
}

/** Fork: writes the recap of a book from its story guide. This calls the AI model. */
export async function writeStoryRecap(bookId: number): Promise<StoryRecap> {
  const response = await api(`/api/v1/books/${bookId}/story-recap`, jsonBody('POST', {}))
  if (!response.ok) throw await apiError(response, 'book.detail.story.recap.failed.write')
  return (await response.json()) as StoryRecap
}

/** Fork: writes one recap of the series' earlier books from their book recaps. This calls the AI model. */
export async function writeStorySoFar(bookId: number, seriesId: number): Promise<SeriesStorySoFar> {
  const response = await api(`/api/v1/books/${bookId}/series/${seriesId}/story-so-far`, jsonBody('POST', {}))
  if (!response.ok) throw await apiError(response, 'book.detail.story.recap.soFar.failed')
  return (await response.json()) as SeriesStorySoFar
}

/** Fork: a book's story guide, or null when it has none. */
export async function getStoryGuideContent(bookId: number): Promise<StoryGuideWebContent | null> {
  const response = await api(`/api/v1/books/${bookId}/story-guide/content`)
  if (response.status === 404) return null
  if (!response.ok) throw await apiError(response, 'book.detail.story.guide.failed')
  return (await response.json()) as StoryGuideWebContent
}
