import { ref } from 'vue'
import type { MetadataScoreWeights } from '@bookorbit/types'
import { DEFAULT_METADATA_SCORE_WEIGHTS } from '@bookorbit/types'
import { api } from '@/lib/api'

const weights = ref<MetadataScoreWeights>({ ...DEFAULT_METADATA_SCORE_WEIGHTS })
/** Fork. True once the server's weights replaced the defaults, so a total worked out from them can be trusted. */
const loaded = ref(false)
let fetchPromise: Promise<void> | null = null

export function useMetadataScoreWeights() {
  function fetchWeights() {
    if (fetchPromise) return fetchPromise
    fetchPromise = api('/api/v1/metadata-score/weights')
      .then((res) => {
        if (res.ok)
          return res.json().then((data: MetadataScoreWeights) => {
            weights.value = data
            loaded.value = true
          })
      })
      .catch(() => undefined)
    return fetchPromise
  }

  function resetFetchCache() {
    fetchPromise = null
  }

  return { weights, loaded, fetchWeights, resetFetchCache }
}
