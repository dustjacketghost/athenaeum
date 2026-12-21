import type {
  BookExplicitInfo,
  SceneSkipBulkEstimate,
  SceneSkipBulkRequest,
  SceneSkipBulkResult,
  SceneSkipEstimate,
  SceneSkipList,
  SceneSkipListSort,
  SceneSkipPassages,
  SceneSkipQueueStatus,
  SceneSkipRule,
  SceneSkipStatus,
  SceneSkipSummary,
  SetBookExplicitRequest,
} from '@bookorbit/types'

import { apiJson, jsonBody } from '@/lib/api-json'

const ADMIN = '/api/v1/admin/ai/features/scene-skip'

export function fetchSceneSkipStatus(bookId: number): Promise<SceneSkipStatus> {
  return apiJson(`/api/v1/books/${bookId}/scene-skip`, undefined, 'sceneSkip.errors.load')
}

export function fetchSceneSkipEstimate(bookId: number): Promise<SceneSkipEstimate> {
  return apiJson(`/api/v1/books/${bookId}/scene-skip/estimate`, undefined, 'sceneSkip.errors.estimate')
}

export function startSceneSkipScan(bookId: number, again: boolean): Promise<SceneSkipStatus> {
  return apiJson(`/api/v1/books/${bookId}/scene-skip`, jsonBody('POST', { again, anyway: true }), 'sceneSkip.errors.scan')
}

export function fetchSceneSkipPassages(bookId: number, fileId: number | null): Promise<SceneSkipPassages> {
  const query = fileId === null ? '' : `?fileId=${fileId}`
  return apiJson(`/api/v1/books/${bookId}/scene-skip/passages${query}`, undefined, 'sceneSkip.errors.scenes')
}

export function fetchBookExplicit(bookId: number): Promise<BookExplicitInfo> {
  return apiJson(`/api/v1/books/${bookId}/explicit`, undefined, 'sceneSkip.errors.scenes')
}

export function saveBookExplicit(bookId: number, explicit: boolean): Promise<BookExplicitInfo> {
  const body: SetBookExplicitRequest = { explicit }
  return apiJson(`/api/v1/books/${bookId}/explicit`, jsonBody('PUT', body), 'sceneSkip.errors.explicit')
}

export function estimateSceneSkipBulk(request: SceneSkipBulkRequest): Promise<SceneSkipBulkEstimate> {
  return apiJson('/api/v1/scene-skip/bulk/estimate', jsonBody('POST', request), 'sceneSkip.errors.estimate')
}

export function queueSceneSkipBulk(request: SceneSkipBulkRequest): Promise<SceneSkipBulkResult> {
  return apiJson('/api/v1/scene-skip/bulk', jsonBody('POST', request), 'sceneSkip.errors.queue')
}

export function fetchSceneSkipSummary(): Promise<SceneSkipSummary> {
  return apiJson(ADMIN, undefined, 'sceneSkip.errors.load')
}

export interface SceneSkipListParams {
  q: string
  sort: SceneSkipListSort
  direction: 'asc' | 'desc'
  offset: number
  limit: number
}

export function fetchSceneSkipScans(params: SceneSkipListParams): Promise<SceneSkipList> {
  const query = new URLSearchParams({
    sort: params.sort,
    direction: params.direction,
    offset: String(params.offset),
    limit: String(params.limit),
  })
  if (params.q.trim()) query.set('q', params.q.trim())
  return apiJson(`${ADMIN}/scans?${query.toString()}`, undefined, 'sceneSkip.errors.load')
}

export function fetchSceneSkipRule(): Promise<SceneSkipRule> {
  return apiJson(`${ADMIN}/rule`, undefined, 'sceneSkip.errors.load')
}

export function saveSceneSkipRule(rule: SceneSkipRule): Promise<SceneSkipRule> {
  return apiJson(`${ADMIN}/rule`, jsonBody('PUT', rule), 'sceneSkip.errors.saveRule')
}

export function fetchSceneSkipQueue(): Promise<SceneSkipQueueStatus> {
  return apiJson(`${ADMIN}/queue`, undefined, 'sceneSkip.errors.load')
}

export function resumeSceneSkipQueue(): Promise<SceneSkipQueueStatus> {
  return apiJson(`${ADMIN}/queue/resume`, jsonBody('POST', {}), 'sceneSkip.errors.queue')
}

export function clearSceneSkipQueue(): Promise<SceneSkipQueueStatus> {
  return apiJson(`${ADMIN}/queue/clear`, jsonBody('POST', {}), 'sceneSkip.errors.queue')
}
