import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useLocalStorage } from '@vueuse/core'

import type { StoryProgress } from '../lib/constellations'

/** Fork: the last chapter the reader says they finished, per book, kept in this browser. */
export function useStoryProgress(bookId: MaybeRefOrGetter<number>) {
  const stored = useLocalStorage<Record<string, string>>('bookorbit.storyProgress', {})

  const progress = computed<StoryProgress | null>({
    get() {
      const value = stored.value[String(toValue(bookId))]
      if (value === undefined || value === '') return null
      if (value === 'all') return 'all'
      const s = Number(value)
      return Number.isInteger(s) ? s : null
    },
    set(value) {
      const key = String(toValue(bookId))
      const { [key]: _dropped, ...rest } = stored.value
      stored.value = value === null ? rest : { ...rest, [key]: String(value) }
    },
  })

  return { progress }
}
