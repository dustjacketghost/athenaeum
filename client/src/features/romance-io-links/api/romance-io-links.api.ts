import type {
  IgnoreRomanceIoBooksRequest,
  IgnoreRomanceIoBooksResult,
  LinkRomanceIoBookRequest,
  RomanceIoBookResult,
  RomanceIoCandidate,
  RomanceIoLinksFilter,
  RomanceIoLinksPage,
  RomanceIoLinkView,
} from '@bookorbit/types'
import { api } from '@/lib/api'

const BASE = '/api/v1/explicit-content/romance-io/links'

/** `status` tells an address that leads nowhere (400, 404) from Romance.io not answering (503). */
export class RomanceIoLinksError extends Error {
  constructor(readonly status: number) {
    super(`Romance.io links request failed with ${status}`)
  }
}

async function read<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await api(`${BASE}${path}`, init)
  if (!res.ok) throw new RomanceIoLinksError(res.status)
  return res.json()
}

function send<T>(path: string, method: 'POST' | 'PUT', body: unknown): Promise<T> {
  return read(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

export function fetchRomanceIoLinks(view: RomanceIoLinkView, filter: RomanceIoLinksFilter, page: number): Promise<RomanceIoLinksPage> {
  const params = new URLSearchParams({ view, page: String(page) })
  if (filter.q) params.set('q', filter.q)
  if (filter.ageGroupId) params.set('ageGroupId', String(filter.ageGroupId))
  return read(`?${params}`)
}

export function searchRomanceIo(title: string, author: string): Promise<RomanceIoCandidate[]> {
  const params = new URLSearchParams({ title: title.slice(0, 200) })
  if (author) params.set('author', author.slice(0, 200))
  return read(`/search?${params}`)
}

export function linkRomanceIoBook(bookId: number, romanceIo: string): Promise<RomanceIoBookResult> {
  return send(`/${bookId}`, 'PUT', { romanceIo } satisfies LinkRomanceIoBookRequest)
}

export function ignoreRomanceIoBooks(request: IgnoreRomanceIoBooksRequest): Promise<IgnoreRomanceIoBooksResult> {
  return send('/ignore', 'POST', request)
}
