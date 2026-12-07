import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { StoryGuideHubLookup } from '@bookorbit/types'

import { getStoryGuideHubLookup } from '../api/story-guide-hub-lookup.api'
import { GUIDE_HUB_ORIGIN } from '../lib/story-guide-hub'

function unavailable(): StoryGuideHubLookup {
  return { state: 'unavailable', matches: [], searchUrl: `${GUIDE_HUB_ORIGIN}/search` }
}

/**
 * Fork. Asks the server whether BookOrbit Guides already has a guide for the book, each time a Build
 * confirmation opens. A lookup that fails reads as unavailable and never holds up a build.
 */
export function useStoryGuideHubLookup(bookId: MaybeRefOrGetter<number>, active: MaybeRefOrGetter<boolean>) {
  const lookup = shallowRef<StoryGuideHubLookup | null>(null)
  const checking = ref(false)
  let controller: AbortController | null = null

  function stop() {
    controller?.abort()
    controller = null
  }

  watch(
    [() => toValue(bookId), () => toValue(active)],
    async ([id, on]) => {
      stop()
      lookup.value = null
      checking.value = on
      if (!on) return
      const current = new AbortController()
      controller = current
      let answer: StoryGuideHubLookup | null = null
      try {
        answer = await getStoryGuideHubLookup(id, current.signal)
      } catch {
        answer = null
      }
      if (controller !== current) return
      controller = null
      lookup.value = answer ?? unavailable()
      checking.value = false
    },
    { immediate: true },
  )

  onScopeDispose(stop)

  const found = computed(() => lookup.value?.state === 'found')

  return { lookup, checking, found }
}
