import { api } from '@/lib/api'
import type { StorygraphBookRating, StorygraphRatingsStatus } from '@bookorbit/types'

const BASE = '/api/v1/storygraph/ratings'

async function readError(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { message?: string }
  return new Error(body.message ?? fallback)
}

export async function fetchStorygraphRatingsStatus(): Promise<StorygraphRatingsStatus> {
  const res = await api(BASE)
  if (!res.ok) throw await readError(res, 'Failed to load StoryGraph ratings')
  return res.json()
}

export async function updateStorygraphRatingsEnabled(enabled: boolean): Promise<StorygraphRatingsStatus> {
  const res = await api(`${BASE}/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  })
  if (!res.ok) throw await readError(res, 'Failed to save')
  return res.json()
}

export async function startStorygraphRatingsRun(): Promise<StorygraphRatingsStatus> {
  const res = await api(`${BASE}/run`, { method: 'POST' })
  if (!res.ok) throw await readError(res, 'Failed to start')
  return res.json()
}

export async function cancelStorygraphRatingsRun(): Promise<StorygraphRatingsStatus> {
  const res = await api(`${BASE}/run`, { method: 'DELETE' })
  if (!res.ok) throw await readError(res, 'Failed to stop')
  return res.json()
}

export async function fetchStorygraphBookRating(bookId: number): Promise<StorygraphBookRating> {
  const res = await api(`${BASE}/books/${bookId}`)
  if (!res.ok) throw await readError(res, 'Failed to load the StoryGraph rating')
  return res.json()
}

export async function refreshStorygraphBookRating(bookId: number): Promise<StorygraphBookRating> {
  const res = await api(`${BASE}/books/${bookId}/refresh`, { method: 'POST' })
  if (!res.ok) throw await readError(res, 'Failed to check StoryGraph')
  return res.json()
}

export async function linkStorygraphBookRating(bookId: number, input: string): Promise<StorygraphBookRating> {
  const res = await api(`${BASE}/books/${bookId}/link`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input }),
  })
  if (!res.ok) throw await readError(res, 'Failed to link the StoryGraph book')
  return res.json()
}
