import type { BulkSetExplicitResult, ExplicitListCheckResult } from '@bookorbit/types'

import { apiJson, jsonBody } from '@/lib/api-json'

const BASE = '/api/v1/explicit-content'

export function checkExplicitList(bookIds: number[]): Promise<ExplicitListCheckResult> {
  return apiJson(`${BASE}/list-check`, jsonBody('POST', { bookIds }), 'tools.explicitList.errors.check')
}

export function markBooksExplicit(bookIds: number[]): Promise<BulkSetExplicitResult> {
  return apiJson(`${BASE}/bulk`, jsonBody('POST', { bookIds, explicit: true }), 'tools.explicitList.errors.mark')
}
