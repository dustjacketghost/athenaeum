import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { SeriesRecapResponse } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { getSeriesRecap, writeStoryRecap, writeStorySoFar } from '../api/story-recap.api'

/** What "The story so far" is busy with: a missing book recap first, then the summary itself. */
export type StorySoFarStep = { seriesId: number; step: 'book'; bookNumber: string | null } | { seriesId: number; step: 'summary' }

/** Fork: "Previously in this series" for a book, and writing a recap for one of its earlier books. */
export function useSeriesRecap(bookId: MaybeRefOrGetter<number>) {
  const data = ref<SeriesRecapResponse | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const writing = ref<number | null>(null)
  const writeErrors = ref<Record<number, string>>({})
  const storyStep = ref<StorySoFarStep | null>(null)
  const storyErrors = ref<Record<number, string>>({})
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
      void load()
    } catch (reason) {
      writeErrors.value = { ...writeErrors.value, [earlierBookId]: errorMessage(reason, 'book.detail.story.recap.failed.write') }
    } finally {
      writing.value = null
    }
  }

  /** Writes any missing book recaps one at a time, then the story so far from all of them. */
  async function writeSoFar(seriesId: number) {
    if (writing.value !== null || storyStep.value !== null) return
    const series = data.value?.series.find((candidate) => candidate.seriesId === seriesId)
    if (!series) return
    const { [seriesId]: _dropped, ...rest } = storyErrors.value
    storyErrors.value = rest
    const forBook = toValue(bookId)
    try {
      for (const book of series.earlier) {
        if (!book.hasGuide || book.recap) continue
        storyStep.value = { seriesId, step: 'book', bookNumber: book.seriesIndex === null ? null : String(Number(book.seriesIndex)) }
        book.recap = await writeStoryRecap(book.bookId)
      }
      storyStep.value = { seriesId, step: 'summary' }
      series.storySoFar = await writeStorySoFar(forBook, seriesId)
    } catch (reason) {
      storyErrors.value = { ...storyErrors.value, [seriesId]: errorMessage(reason, 'book.detail.story.recap.soFar.failed') }
    } finally {
      storyStep.value = null
      if (toValue(bookId) === forBook) void load()
    }
  }

  watch(
    () => toValue(bookId),
    () => {
      data.value = null
      writeErrors.value = {}
      storyErrors.value = {}
      void load()
    },
    { immediate: true },
  )

  return { data, loading, error, writing, writeErrors, storyStep, storyErrors, load, write, writeSoFar }
}
