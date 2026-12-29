import { computed } from 'vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'

/**
 * Fork. True when metadata is edited in place on the Details page, in any Details layout. The Editing switch then
 * replaces the Edit Metadata tab.
 */
export function useEditOnDetailsPage() {
  const { editMetadataLayout } = useDisplaySettings()
  return computed(() => editMetadataLayout.value === 'details')
}

/**
 * Fork. True when the Details page has an Editing switch: always in the book spread and cinematic layouts, where it
 * opens whichever Edit Metadata layout is chosen, and in the original layout only when editing in place.
 */
export function useDetailsEditingSwitch() {
  const { editMetadataLayout, bookDetailsLayout } = useDisplaySettings()
  return computed(() => editMetadataLayout.value === 'details' || bookDetailsLayout.value !== 'original')
}
