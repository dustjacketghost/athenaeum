import type { YearReviewResponse } from '@bookorbit/types'

import { apiJson } from '@/lib/api-json'

export function getYearReview(year: number): Promise<YearReviewResponse> {
  return apiJson(`/api/v1/year-review/${year}`, undefined, 'yearReview.errors.load')
}
