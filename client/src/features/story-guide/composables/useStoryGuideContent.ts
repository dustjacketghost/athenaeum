import { ref } from 'vue'
import type { StoryGuideWebContent } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { getStoryGuideContent } from '../api/story-recap.api'

/** Fork: a book's story guide, read once when first asked for. */
export function useStoryGuideContent() {
  const content = ref<StoryGuideWebContent | null>(null)
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

  async function load(bookId: number) {
    if (loading.value || loaded.value) return
    loading.value = true
    error.value = null
    try {
      content.value = await getStoryGuideContent(bookId)
      loaded.value = true
    } catch (reason) {
      error.value = errorMessage(reason, 'book.detail.story.guide.failed')
    } finally {
      loading.value = false
    }
  }

  function reset() {
    content.value = null
    loaded.value = false
    error.value = null
  }

  return { content, loading, loaded, error, load, reset }
}
