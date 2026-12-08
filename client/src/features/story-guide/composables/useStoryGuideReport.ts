import { onScopeDispose, ref, shallowRef } from 'vue'
import type { StoryGuideBuildReport } from '@bookorbit/types'

import { getStoryGuideBuildReport } from '../api/story-guide-report.api'

export type StoryGuideReportState = 'idle' | 'loading' | 'ready' | 'failed'

/** Fork. Loads a guide's build report when the person asks for it; a newer request wins over an older one. */
export function useStoryGuideReport() {
  const report = shallowRef<StoryGuideBuildReport | null>(null)
  const state = ref<StoryGuideReportState>('idle')
  let controller: AbortController | null = null

  function clear() {
    controller?.abort()
    controller = null
    report.value = null
    state.value = 'idle'
  }

  async function load(bookId: number, fileId: number | null) {
    clear()
    const current = new AbortController()
    controller = current
    state.value = 'loading'
    try {
      const answer = await getStoryGuideBuildReport(bookId, fileId, current.signal)
      if (controller !== current) return
      report.value = answer.report
      state.value = 'ready'
    } catch {
      if (controller !== current) return
      state.value = 'failed'
    }
    controller = null
  }

  onScopeDispose(clear)

  return { report, state, load, clear }
}
