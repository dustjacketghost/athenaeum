import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import { useDocumentVisibility } from '@vueuse/core'
import { useMetadataCardDismissal, type MetadataCardScope } from './useMetadataCardDismissal'

export const PILL_VISIBLE_MS = 6000

/** What the author and book queues have in common. Books have no rate limit of their own, so `waiting` stays 0. */
export type FetchRun = {
  queued: number
  processing: number
  waiting: number
  failed: number
  latestFailureAt: string | null
  paused: boolean
  sessionTotal: number
  sessionDone: number
  sessionFailed: number
  currentItemName: string | null
}

export type FinishedRun = { done: number; total: number; failed: number }

type FetchRunPillOptions = {
  userId: ComputedRef<number | null>
  /** The page shows this queue itself, so the pill stays away. */
  suppressed: Ref<boolean>
  /** Someone is pointing at the pill or has it open, so it must not leave. */
  held: Ref<boolean>
  onFinishSuppressed: (result: FinishedRun) => void
}

function isWorking(run: FetchRun): boolean {
  return run.queued + run.processing + run.waiting > 0
}

function isOnlyWaiting(run: FetchRun): boolean {
  return run.waiting > 0 && run.queued + run.processing === 0
}

/**
 * Shows the pill briefly when a run starts and again when it ends. The server clears its session
 * right after the last item, so the result is kept here for as long as the pill shows it.
 */
export function useFetchRunPill(scope: MetadataCardScope, run: Ref<FetchRun>, options: FetchRunPillOptions) {
  const { userId, suppressed, held, onFinishSuppressed } = options
  const working = computed(() => isWorking(run.value))
  const finished = ref<FinishedRun | null>(null)
  const resting = ref(false)
  const { dismissed, dismiss: dismissCard } = useMetadataCardDismissal(scope, run, working, userId)
  const documentVisibility = useDocumentVisibility()
  let dismissedThisRun = false

  watch(run, (next, previous) => {
    if (isWorking(next)) {
      finished.value = null
      if (!isWorking(previous)) dismissedThisRun = false
      // Retries of waiting items go straight to processing, so only newly added items are queued here.
      else if (isOnlyWaiting(previous) && next.queued > 0) resting.value = suppressed.value
      return
    }
    // Cancelling clears the session first. The book session never counts failures as done, so done can stay below total.
    if (!isWorking(previous) || next.sessionTotal === 0) return
    const result = { done: next.sessionDone, total: next.sessionTotal, failed: next.sessionFailed }
    if (suppressed.value) onFinishSuppressed(result)
    else if (!dismissedThisRun) finished.value = result
  })

  // Items only waiting out a rate limit can sit for hours, so finding them is not a run starting.
  watch(
    working,
    (active) => {
      resting.value = active && isOnlyWaiting(run.value)
    },
    { immediate: true },
  )

  watch(
    [suppressed, working],
    ([hidden, active]) => {
      if (hidden && active) resting.value = true
    },
    { immediate: true },
  )

  // A dismissal is remembered by the failures it covered, so it can still apply when a later run ends without new ones.
  const visible = computed(
    () => !suppressed.value && !resting.value && (finished.value !== null || (!dismissed.value && (working.value || run.value.failed > 0))),
  )

  function dismiss() {
    if (working.value) dismissedThisRun = true
    dismissCard()
    finished.value = null
  }

  function hide() {
    if (working.value) resting.value = true
    else dismiss()
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    [visible, working, held, documentVisibility],
    ([shown, , isHeld, pageVisibility]) => {
      clearTimeout(timer)
      if (shown && !isHeld && pageVisibility === 'visible') timer = setTimeout(hide, PILL_VISIBLE_MS)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))

  return { visible, working, finished, dismiss, hide }
}
