import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SceneSkipList, SceneSkipListItem, SceneSkipListSort, SceneSkipQueueStatus, SceneSkipSummary } from '@bookorbit/types'

import { clearSceneSkipQueue, fetchSceneSkipQueue, fetchSceneSkipScans, fetchSceneSkipSummary, resumeSceneSkipQueue } from '../api/scene-skip.api'

export const SCENE_SKIP_PAGE_SIZE = 50
export const SCENE_SKIP_SEARCH_DELAY_MS = 300
/** While books wait or scan, the page checks on them this often. */
export const SCENE_SKIP_JOBS_POLL_MS = 10_000

function defaultDirection(sort: SceneSkipListSort): 'asc' | 'desc' {
  return sort === 'title' ? 'asc' : 'desc'
}

/**
 * Fork: the Jobs area's Scene skip tab: the totals, the scan queue, and one page of scans, searched by
 * title and sorted by a column. Answers older than one already shown are dropped.
 */
export function useSceneSkipJobs() {
  const query = ref('')
  const search = ref('')
  const sort = ref<SceneSkipListSort>('scanned')
  const direction = ref<'asc' | 'desc'>('desc')
  const offset = ref(0)

  const list = ref<SceneSkipList | null>(null)
  const loading = ref(true)
  const failed = ref(false)
  const summary = ref<SceneSkipSummary | null>(null)
  const queue = ref<SceneSkipQueueStatus | null>(null)
  const queueBusy = ref(false)

  const items = computed<SceneSkipListItem[]>(() => list.value?.items ?? [])
  const total = computed(() => list.value?.total ?? 0)
  const searching = computed(() => search.value.length > 0)
  const active = computed(() => (queue.value?.waiting ?? 0) > 0 || (summary.value?.running ?? 0) > 0)

  let generation = 0
  let searchTimer: ReturnType<typeof setTimeout> | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null

  async function load(): Promise<void> {
    const current = ++generation
    failed.value = false
    try {
      const next = await fetchSceneSkipScans({
        q: search.value,
        sort: sort.value,
        direction: direction.value,
        offset: offset.value,
        limit: SCENE_SKIP_PAGE_SIZE,
      })
      if (current === generation) list.value = next
    } catch {
      if (current === generation) failed.value = true
    } finally {
      if (current === generation) loading.value = false
    }
  }

  async function loadOverview(): Promise<void> {
    const [summaryResult, queueResult] = await Promise.allSettled([fetchSceneSkipSummary(), fetchSceneSkipQueue()])
    if (summaryResult.status === 'fulfilled') summary.value = summaryResult.value
    if (queueResult.status === 'fulfilled') queue.value = queueResult.value
  }

  function schedulePoll() {
    if (pollTimer) clearTimeout(pollTimer)
    pollTimer = null
    if (!active.value) return
    pollTimer = setTimeout(() => void refresh(), SCENE_SKIP_JOBS_POLL_MS)
  }

  async function refresh(): Promise<void> {
    await Promise.all([load(), loadOverview()])
    schedulePoll()
  }

  function sortBy(next: SceneSkipListSort) {
    if (sort.value === next) direction.value = direction.value === 'asc' ? 'desc' : 'asc'
    else {
      sort.value = next
      direction.value = defaultDirection(next)
    }
    offset.value = 0
  }

  function clearSearch() {
    query.value = ''
  }

  async function resume() {
    queueBusy.value = true
    try {
      queue.value = await resumeSceneSkipQueue()
      schedulePoll()
    } finally {
      queueBusy.value = false
    }
  }

  async function clear() {
    queueBusy.value = true
    try {
      queue.value = await clearSceneSkipQueue()
    } finally {
      queueBusy.value = false
    }
  }

  watch(query, (value) => {
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      search.value = value.trim()
      offset.value = 0
    }, SCENE_SKIP_SEARCH_DELAY_MS)
  })

  watch([search, sort, direction, offset], () => void load())

  onMounted(() => void refresh())

  onBeforeUnmount(() => {
    if (searchTimer) clearTimeout(searchTimer)
    if (pollTimer) clearTimeout(pollTimer)
  })

  return {
    query,
    sort,
    direction,
    offset,
    items,
    total,
    loading,
    failed,
    searching,
    summary,
    queue,
    queueBusy,
    load,
    refresh,
    sortBy,
    clearSearch,
    resume,
    clear,
  }
}
