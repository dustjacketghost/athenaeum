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

  watch(run, (next, previous) => {
    if (isWorking(next)) {
      finished.value = null
      return
    }
    if (!isWorking(previous) || next.sessionTotal === 0 || next.sessionDone < next.sessionTotal) return
    const result = { done: next.sessionDone, total: next.sessionTotal, failed: next.sessionFailed }
    if (suppressed.value) onFinishSuppressed(result)
    else finished.value = result
  })

  // Items only waiting out a rate limit can sit for hours, so finding them is not a run starting.
  watch(
    working,
    (active) => {
      resting.value = active && run.value.queued + run.value.processing === 0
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

  const visible = computed(
    () => !suppressed.value && !dismissed.value && !resting.value && (working.value || finished.value !== null || run.value.failed > 0),
  )

  function dismiss() {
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
