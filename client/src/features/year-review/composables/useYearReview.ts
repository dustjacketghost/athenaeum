import { ref, watch, type Ref } from 'vue'
import type { YearReviewResponse } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { getYearReview } from '../api/year-review'

export function useYearReview(year: Ref<number>) {
  const review = ref<YearReviewResponse | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  let request = 0

  async function load() {
    const mine = ++request
    loading.value = true
    error.value = null
    try {
      const answer = await getYearReview(year.value)
      if (mine === request) review.value = answer
    } catch (reason) {
      if (mine !== request) return
      review.value = null
      error.value = errorMessage(reason, 'yearReview.errors.load')
    } finally {
      if (mine === request) loading.value = false
    }
  }

  function loadYear() {
    review.value = null
    return load()
  }

  watch(year, loadYear, { immediate: true })

  return { review, loading, error, reload: load }
}
