import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { StoryGuideHubLookup } from '@bookorbit/types'

import { getStoryGuideHubLookup } from '../api/story-guide-hub-lookup.api'
import { GUIDE_HUB_ORIGIN } from '../lib/story-guide-hub'

function unavailable(): StoryGuideHubLookup {
  return { state: 'unavailable', matches: [], searchUrl: `${GUIDE_HUB_ORIGIN}/search` }
}

/**
 * Fork. Asks the server, when the person presses Check, whether BookOrbit Guides already has a guide
 * for the book. A lookup that fails reads as unavailable and never holds up a build.
 */
export function useStoryGuideHubLookup(bookId: MaybeRefOrGetter<number>) {
  const lookup = shallowRef<StoryGuideHubLookup | null>(null)
  const checking = ref(false)
  let controller: AbortController | null = null

  function clear() {
    controller?.abort()
    controller = null
    lookup.value = null
    checking.value = false
  }

  async function check() {
    clear()
    const current = new AbortController()
    controller = current
    checking.value = true
    let answer: StoryGuideHubLookup | null = null
    try {
      answer = await getStoryGuideHubLookup(toValue(bookId), current.signal)
    } catch {
      answer = null
    }
    if (controller !== current) return
    controller = null
    lookup.value = answer ?? unavailable()
    checking.value = false
  }

  watch(() => toValue(bookId), clear)
  onScopeDispose(clear)

  const found = computed(() => lookup.value?.state === 'found')
  /** Something to show: an answer, or a check on its way. */
  const shown = computed(() => checking.value || lookup.value !== null)

  return { lookup, checking, found, shown, check, clear }
}
