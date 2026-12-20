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
