import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { SceneSkipEstimate, SceneSkipStatus } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { fetchSceneSkipEstimate, fetchSceneSkipStatus, startSceneSkipScan } from '../api/scene-skip.api'

/** How often a running scan is checked on; a scan takes minutes. */
export const SCENE_SKIP_POLL_MS = 5_000

/**
 * Fork: one book's scene skip scan on the book page: what it found and cost, what scanning it would
 * cost, and starting a scan. A running scan is checked on until it ends.
 */
export function useSceneSkipBook(bookId: Ref<number>) {
  const status = ref<SceneSkipStatus | null>(null)
  const loadFailed = ref(false)
  const estimate = ref<SceneSkipEstimate | null>(null)
  const estimating = ref(false)
  const estimateError = ref<string | null>(null)
  const starting = ref(false)
  const startError = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null

  const running = computed(() => status.value?.state === 'running')

  function stopPolling() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function schedule(id: number) {
    stopPolling()
    if (status.value?.state === 'running') timer = setTimeout(() => void load(id), SCENE_SKIP_POLL_MS)
  }

  async function load(id: number) {
    try {
      const next = await fetchSceneSkipStatus(id)
      if (id !== bookId.value) return
      status.value = next
      loadFailed.value = false
      schedule(id)
    } catch {
      if (id === bookId.value) loadFailed.value = true
    }
  }

  async function loadEstimate() {
    const id = bookId.value
    estimate.value = null
    estimateError.value = null
    estimating.value = true
    try {
      const next = await fetchSceneSkipEstimate(id)
      if (id === bookId.value) estimate.value = next
    } catch (reason) {
      if (id === bookId.value) estimateError.value = errorMessage(reason, 'sceneSkip.errors.estimate')
    } finally {
      estimating.value = false
    }
  }

  async function scan(): Promise<boolean> {
    const id = bookId.value
    starting.value = true
    startError.value = null
    try {
      const next = await startSceneSkipScan(id, status.value?.state === 'ready' || status.value?.state === 'failed')
      if (id !== bookId.value) return false
      status.value = next
      schedule(id)
      return true
    } catch (reason) {
      if (id === bookId.value) startError.value = errorMessage(reason, 'sceneSkip.errors.scan')
      return false
    } finally {
      starting.value = false
    }
  }

  watch(
    bookId,
    (id) => {
      stopPolling()
      status.value = null
      estimate.value = null
      void load(id)
    },
    { immediate: true },
  )

  onScopeDispose(stopPolling)

  return {
    status,
    loadFailed,
    running,
    estimate,
    estimating,
    estimateError,
    starting,
    startError,
    load: () => load(bookId.value),
    loadEstimate,
    scan,
  }
}
