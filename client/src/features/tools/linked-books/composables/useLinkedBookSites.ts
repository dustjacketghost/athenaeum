import { computed } from 'vue'
import { useRomanceIoAvailable } from '@/features/romance-io-links/composables/useRomanceIoAvailable'
import { useStorygraphConnected } from '@/features/storygraph/composables/useStorygraphConnected'

export type LinkedBookSiteId = 'storygraph' | 'romance-io'

export interface LinkedBookSite {
  id: LinkedBookSiteId
  label: string
}

/**
 * Fork: the sites this person can check links for, in the order Tools > Linked Books offers them.
 * The sidebar and the Tools header read this too, so it stays free of the lists themselves.
 */
export function useLinkedBookSites() {
  const { connected: storygraph, ready: storygraphReady } = useStorygraphConnected()
  const { available: romanceIo, ready: romanceIoReady } = useRomanceIoAvailable()

  const sites = computed<LinkedBookSite[]>(() => {
    const result: LinkedBookSite[] = []
    if (storygraph.value) result.push({ id: 'storygraph', label: 'StoryGraph' })
    if (romanceIo.value) result.push({ id: 'romance-io', label: 'Romance.io' })
    return result
  })
  const ready = computed(() => storygraphReady.value && romanceIoReady.value)

  return { sites, ready }
}
