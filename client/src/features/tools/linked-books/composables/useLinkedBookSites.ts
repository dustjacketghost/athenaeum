import { computed } from 'vue'
import { useStorygraphConnected } from '@/features/storygraph/composables/useStorygraphConnected'

export type LinkedBookSiteId = 'storygraph'

export interface LinkedBookSite {
  id: LinkedBookSiteId
  label: string
}

/**
 * Fork: the sites this person can check links for, in the order Tools > Linked Books offers them.
 * The sidebar and the Tools header read this too, so it stays free of the lists themselves.
 */
export function useLinkedBookSites() {
  const { connected: storygraph, ready } = useStorygraphConnected()

  const sites = computed<LinkedBookSite[]>(() => {
    const result: LinkedBookSite[] = []
    if (storygraph.value) result.push({ id: 'storygraph', label: 'StoryGraph' })
    return result
  })

  return { sites, ready }
}
