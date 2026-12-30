import { ref, watch, type Ref } from 'vue'
import type { BookFileWriteActivity } from '@bookorbit/types'
import { apiJson } from '@/lib/api-json'

const POLL_MS = 1000

/**
 * The rewrite of the book's files that a chapter save or write is waiting behind, such as new metadata
 * going into a large audiobook. Null while nothing is in the way. It only asks while `waiting`, and
 * first after a moment, since most saves are over by then.
 */
export function useEarlierFileWrite(bookId: Ref<number>, waiting: Ref<boolean>) {
  const earlierWrite = ref<{ percent: number | null } | null>(null)

  watch(
    [bookId, waiting],
    ([id, isWaiting], _previous, onCleanup) => {
      earlierWrite.value = null
      if (!isWaiting) return
      const request = new AbortController()
      let timer: ReturnType<typeof setTimeout>

      async function poll() {
        try {
          const activity = await apiJson<BookFileWriteActivity>(
            `/api/v1/books/${id}/chapters/file-write`,
            { signal: request.signal },
            'book.detail.chapters.errors.operation',
          )
          if (request.signal.aborted) return
          earlierWrite.value = activity.active ? { percent: activity.percent } : null
        } catch {
          // Only the progress is lost; the save itself reports its own failure.
        }
        if (!request.signal.aborted) timer = setTimeout(poll, POLL_MS)
      }

      timer = setTimeout(poll, POLL_MS)
      onCleanup(() => {
        clearTimeout(timer)
        request.abort()
      })
    },
    { immediate: true },
  )

  return { earlierWrite }
}
