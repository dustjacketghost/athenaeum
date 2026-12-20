import { computed } from 'vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'

/**
 * Fork. True when metadata is edited in place on the Details page. That needs one of the fork's Details
 * layouts; with the original Details page the Edit Metadata tab stays and shows the Property sheet.
 */
export function useEditOnDetailsPage() {
  const { editMetadataLayout, bookDetailsLayout } = useDisplaySettings()
  return computed(() => editMetadataLayout.value === 'details' && bookDetailsLayout.value !== 'original')
}

/**
 * Fork. True when the Details page has its own Editing switch in place of the Edit Metadata tab: the book spread
 * and cinematic layouts. The switch opens whichever Edit Metadata layout is chosen, in place or as a whole page.
 */
export function useDetailsEditingSwitch() {
  const { bookDetailsLayout } = useDisplaySettings()
  return computed(() => bookDetailsLayout.value !== 'original')
}
