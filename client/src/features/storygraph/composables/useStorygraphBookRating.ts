import { computed, ref, watch, type Ref } from 'vue'
import type { StorygraphBookRating } from '@bookorbit/types'
import { currentRatingScale, toScaleValue } from '@/features/book/lib/rating-scale'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { cancelStorygraphPendingLink } from '../api/storygraph.api'
import { fetchStorygraphBookRating, linkStorygraphBookRating, refreshStorygraphBookRating } from '../api/storygraph-ratings.api'

/** Fork: one book's StoryGraph rating, with a check-now and a fix-the-match. */
export function useStorygraphBookRating(bookId: Ref<number>, onChanged: () => void) {
  const { hasPermission } = usePermissions()
  const state = ref<StorygraphBookRating | null>(null)
  const working = ref(false)
  const actionError = ref<string | null>(null)
  let requestId = 0

  const visible = computed(() => state.value?.available === true)
  const storygraphUrl = computed(() => (state.value?.storygraphBookId ? `https://app.thestorygraph.com/books/${state.value.storygraphBookId}` : null))
  const pendingLink = computed(() => state.value?.pendingLink ?? null)
  const waiting = computed(() => actionError.value === null && pendingLink.value?.status === 'waiting')
  const error = computed(() => {
    if (actionError.value !== null || !pendingLink.value) return actionError.value
    return waiting.value ? 'New link saved, waiting for StoryGraph to answer' : 'StoryGraph has no book at the new link'
  })
  const label = computed(() => {
    const current = state.value
    if (!current) return ''
    if (current.rating !== null) return toScaleValue(current.rating, currentRatingScale.value).toFixed(2)
    switch (current.outcome) {
      case 'rated':
        return 'Locked'
      case 'unrated':
        return 'No rating yet'
      case 'no_match':
        return 'Not found'
      case 'failed':
        return 'Could not check'
      default:
        return 'Not checked yet'
    }
  })

  watch(
    bookId,
    async (id) => {
      const current = ++requestId
      state.value = null
      actionError.value = null
      if (!hasPermission('storygraph_sync')) return
      try {
        const next = await fetchStorygraphBookRating(id)
        if (current === requestId) state.value = next
      } catch {
        if (current === requestId) state.value = null
      }
    },
    { immediate: true },
  )

  async function run(call: (id: number) => Promise<StorygraphBookRating>): Promise<boolean> {
    if (working.value) return false
    const id = bookId.value
    const before = state.value?.rating ?? null
    working.value = true
    actionError.value = null
    try {
      const next = await call(id)
      if (bookId.value !== id) return false
      state.value = next
      if (next.rating !== before) onChanged()
      return true
    } catch (err) {
      if (bookId.value === id) actionError.value = err instanceof Error ? err.message : 'Something went wrong'
      return false
    } finally {
      working.value = false
    }
  }

  const refresh = () => run(refreshStorygraphBookRating)
  const link = (input: string) => run((id) => linkStorygraphBookRating(id, input))
  const cancelLink = () =>
    run(async (id) => {
      await cancelStorygraphPendingLink(id)
      return fetchStorygraphBookRating(id)
    })

  return { state, visible, label, storygraphUrl, pendingLink, waiting, working, error, refresh, link, cancelLink }
}
