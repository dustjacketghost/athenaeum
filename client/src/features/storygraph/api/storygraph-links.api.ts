import { api } from '@/lib/api'
import type { ConfirmStorygraphLinkPayload, StorygraphLinkView, StorygraphLinksPage } from '@bookorbit/types'

const BASE = '/api/v1/storygraph/links'

export async function fetchStorygraphLinks(view: StorygraphLinkView, search: string, page: number): Promise<StorygraphLinksPage> {
  const params = new URLSearchParams({ view, page: String(page) })
  if (search) params.set('q', search)
  const res = await api(`${BASE}?${params}`)
  if (!res.ok) throw new Error('Failed to load StoryGraph links')
  return res.json()
}

/** False when the book is linked to something else by now. */
export async function confirmStorygraphLink(bookId: number, storygraphBookId: string): Promise<boolean> {
  const payload: ConfirmStorygraphLinkPayload = { storygraphBookId }
  const res = await api(`${BASE}/${bookId}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (res.status === 409) return false
  if (!res.ok) throw new Error('Failed to confirm the StoryGraph link')
  return true
}
