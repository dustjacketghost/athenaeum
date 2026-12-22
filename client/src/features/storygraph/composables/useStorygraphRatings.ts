import { computed, onScopeDispose, ref, getCurrentScope } from 'vue'
import type { StorygraphRatingsStatus } from '@bookorbit/types'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import {
  cancelStorygraphRatingsRun,
  fetchStorygraphRatingsStatus,
  startStorygraphRatingsRun,
  updateStorygraphRatingsEnabled,
} from '../api/storygraph-ratings.api'

const POLL_MS = 4000

/** Fork: the StoryGraph ratings switch and the progress of the pass reading them. */
export function useStorygraphRatings() {
  const { hasPermission } = usePermissions()
  const status = ref<StorygraphRatingsStatus | null>(null)
  const busy = ref(false)
  const error = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  /** Bumped by every request, so an older answer never replaces a newer one. */
  let latest = 0

  const allowed = computed(() => hasPermission('storygraph_sync'))

  function stopPolling(): void {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function schedulePoll(): void {
    stopPolling()
    if (!disposed && status.value?.running) timer = setTimeout(() => void load(), POLL_MS)
  }

  async function load(): Promise<void> {
    if (!allowed.value) return
    const request = ++latest
    try {
      const next = await fetchStorygraphRatingsStatus()
      if (request !== latest) return
      status.value = next
      error.value = null
    } catch (err) {
      if (request !== latest) return
      error.value = err instanceof Error ? err.message : 'Failed to load StoryGraph ratings'
    }
    schedulePoll()
  }

  async function act(call: () => Promise<StorygraphRatingsStatus>): Promise<void> {
    latest += 1
    stopPolling()
    busy.value = true
    error.value = null
    try {
      status.value = await call()
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Something went wrong'
    } finally {
      busy.value = false
    }
    schedulePoll()
  }

  const setEnabled = (enabled: boolean) => act(() => updateStorygraphRatingsEnabled(enabled))
  const start = () => act(startStorygraphRatingsRun)
  const cancel = () => act(cancelStorygraphRatingsRun)

  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      stopPolling()
    })
  }

  return { status, busy, error, allowed, load, setEnabled, start, cancel }
}
