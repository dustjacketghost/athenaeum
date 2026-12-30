import { computed, ref } from 'vue'
import type { BookExplicitInfo, SceneSkipPassages } from '@bookorbit/types'

import { fetchBookExplicit, fetchSceneSkipPassages, saveBookExplicit } from '../api/scene-skip.api'

/**
 * Fork: one scan opened in Jobs > Scene skip: the scenes it found and the book's explicit flag, so a
 * person can check the flag and keep, remove or set it without opening Edit Metadata.
 */
export function useSceneSkipScenes(bookId: number, fileId: number | null) {
  const passages = ref<SceneSkipPassages | null>(null)
  const info = ref<BookExplicitInfo | null>(null)
  const loading = ref(true)
  const failed = ref(false)
  const saving = ref(false)

  const needsReview = computed(() => info.value?.explicit === true && (info.value.source === 'scene_skip' || info.value.source === 'romance_io'))

  async function load(): Promise<void> {
    loading.value = true
    failed.value = false
    try {
      const [nextPassages, nextInfo] = await Promise.all([fetchSceneSkipPassages(bookId, fileId), fetchBookExplicit(bookId)])
      passages.value = nextPassages
      info.value = nextInfo
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  /** Throws when the save fails, so the caller can say so. */
  async function setExplicit(explicit: boolean): Promise<void> {
    saving.value = true
    try {
      info.value = await saveBookExplicit(bookId, explicit)
    } finally {
      saving.value = false
    }
  }

  return { passages, info, loading, failed, saving, needsReview, load, setExplicit }
}
