import { computed } from 'vue'
import { Permission, ROMANCE_IO_PROVIDER_KEY } from '@bookorbit/types'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useMetadataProviderLabels } from '@/features/book/composables/useMetadataProviderLabels'

/** Fork: whether this person may go through Romance.io's matches: it is switched on, and theirs to manage. */
export function useRomanceIoAvailable() {
  const { hasPermission } = usePermissions()
  const allowed = computed(() => hasPermission(Permission.ManageMetadataConfig))
  const providers = computed(() => (allowed.value ? useMetadataProviderLabels() : null))

  const available = computed(() => Boolean(providers.value?.labels.value[ROMANCE_IO_PROVIDER_KEY]))
  const ready = computed(() => providers.value?.settled.value ?? true)
  return { available, ready }
}
