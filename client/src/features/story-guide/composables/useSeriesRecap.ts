import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { SeriesRecapResponse } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { getSeriesRecap, writeStoryRecap } from '../api/story-recap.api'

/** Fork: "Previously in this series" for a book, and writing a recap for one of its earlier books. */
export function useSeriesRecap(bookId: MaybeRefOrGetter<number>) {
  const data = ref<SeriesRecapResponse | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const writing = ref<number | null>(null)
  const writeErrors = ref<Record<number, string>>({})
  let generation = 0

  async function load() {
    const mine = ++generation
    loading.value = true
    error.value = null
    try {
      const result = await getSeriesRecap(toValue(bookId))
      if (mine === generation) data.value = result
    } catch (reason) {
      if (mine === generation) error.value = errorMessage(reason, 'book.detail.story.recap.failed.load')
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  async function write(earlierBookId: number) {
    if (writing.value !== null) return
    writing.value = earlierBookId
    const { [earlierBookId]: _dropped, ...rest } = writeErrors.value
    writeErrors.value = rest
    try {
      const recap = await writeStoryRecap(earlierBookId)
      for (const series of data.value?.series ?? []) {
        for (const book of series.earlier) if (book.bookId === earlierBookId) book.recap = recap
      }
    } catch (reason) {
      writeErrors.value = { ...writeErrors.value, [earlierBookId]: errorMessage(reason, 'book.detail.story.recap.failed.write') }
    } finally {
      writing.value = null
    }
  }

  watch(
    () => toValue(bookId),
    () => {
      data.value = null
      writeErrors.value = {}
      void load()
    },
    { immediate: true },
  )

  return { data, loading, error, writing, writeErrors, load, write }
}
