import type { UnavailableBook, UnavailableBooksResult } from '@bookorbit/types'
import { api } from '@/lib/api'

export async function getUnavailableBooks(ids: number[]): Promise<UnavailableBook[]> {
  const response = await api(`/api/v1/maintenance/unavailable-books?ids=${ids.join(',')}`)
  if (!response.ok) throw new Error('unavailable_books_failed')
  return ((await response.json()) as UnavailableBooksResult).items
}
