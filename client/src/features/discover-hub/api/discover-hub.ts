import type {
  DiscoverCancelRequestsResult,
  DiscoverHiddenBooksPage,
  DiscoverRequestedPage,
  DiscoverRequestPayload,
  DiscoverRequestResult,
} from '@bookorbit/types'

import { apiJson, apiSend, jsonBody } from '@/lib/api-json'

const BASE = '/api/v1/discover-hub'

export function requestSuggestion(payload: DiscoverRequestPayload): Promise<DiscoverRequestResult> {
  return apiJson(`${BASE}/requests`, jsonBody('POST', payload), 'newReleases.errors.request')
}

/** Lists requests filed with the request form under Requested books, as one-click ones are. */
export function recordRequests(requestIds: number[]): Promise<void> {
  return apiSend(`${BASE}/requests/record`, jsonBody('POST', { requestIds }), 'newReleases.errors.request')
}

export function cancelRequests(requestIds: number[]): Promise<DiscoverCancelRequestsResult> {
  return apiJson(`${BASE}/requests/cancel`, jsonBody('POST', { requestIds }), 'discoverHub.requested.cancelFailed')
}

export function getRequestedBooks(offset: number): Promise<DiscoverRequestedPage> {
  return apiJson(`${BASE}/requests?offset=${offset}`, undefined, 'discover.page.listFailed')
}

export function getHiddenBooks(offset: number): Promise<DiscoverHiddenBooksPage> {
  return apiJson(`${BASE}/hidden?offset=${offset}`, undefined, 'discover.page.listFailed')
}

export function restoreHiddenBook(key: string): Promise<void> {
  return apiSend(`${BASE}/hidden/restore`, jsonBody('POST', { key }), 'discover.undoFailed')
}

export function restoreAllHiddenBooks(): Promise<void> {
  return apiSend(`${BASE}/hidden`, { method: 'DELETE' }, 'discover.undoFailed')
}
