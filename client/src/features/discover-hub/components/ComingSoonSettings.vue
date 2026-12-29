<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { LoaderCircle } from '@lucide/vue'
import {
  NEW_RELEASE_RETENTION_DAYS,
  type NewReleaseDelivery,
  type NewReleaseRetentionDays,
  type UpdateNewReleasesUserSettingsPayload,
} from '@bookorbit/types'
import { useNewReleases } from '@/features/new-releases/composables/useNewReleases'
import { formatRelativeFromNow } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'

/** Fork: one reader's own choices for Coming soon. */
const DELIVERIES: NewReleaseDelivery[] = ['suggest', 'request', 'series']
const { t } = useI18n()
const { overview, loading, failed, load, saveSettings } = useNewReleases()
const saving = ref(false)

const serverChoice = computed(() => (overview.value ? t(`newReleases.delivery.${overview.value.server.defaultDelivery}`) : ''))
const checked = computed(() => {
  const at = overview.value?.lastCheckedAt
  return at ? t('newReleases.lastChecked', { when: formatRelativeFromNow(new Date(at)) }) : ''
})

onMounted(load)

async function save(settings: UpdateNewReleasesUserSettingsPayload, message: string) {
  saving.value = true
  try {
    await saveSettings(settings)
    toast.success(message)
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.saveSettings'))
  } finally {
    saving.value = false
  }
}
function changeRetention(event: Event) {
  const days = Number((event.target as HTMLSelectElement).value) as NewReleaseRetentionDays
  void save({ retentionDays: days }, t('newReleases.retention.saved', { days }))
}
function changeDelivery(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  void save({ delivery: value === 'default' ? null : (value as NewReleaseDelivery) }, t('newReleases.delivery.saved'))
}
</script>

<template>
  <p v-if="loading && !overview" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
    <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{ t('common.loading') }}
  </p>
  <p v-else-if="failed && !overview" role="alert" class="text-sm text-destructive">{{ t('newReleases.errors.load') }}</p>
  <div v-else-if="overview" class="divide-y divide-border rounded-xl border border-border bg-card/60">
    <label class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
      {{ t('newReleases.retention.label') }}
      <select
        class="select-field h-9 w-full sm:w-72"
        :value="overview.user.retentionDays"
        :disabled="saving"
        data-testid="new-releases-retention"
        @change="changeRetention"
      >
        <option v-for="days in NEW_RELEASE_RETENTION_DAYS" :key="days" :value="days">{{ t('newReleases.retention.days', { days }) }}</option>
      </select>
    </label>
    <label class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
      {{ t('newReleases.delivery.label') }}
      <select
        class="select-field h-9 w-full sm:w-72"
        :value="overview.user.delivery ?? 'default'"
        :disabled="saving"
        data-testid="new-releases-delivery"
        @change="changeDelivery"
      >
        <option value="default">{{ t('newReleases.delivery.default', { choice: serverChoice }) }}</option>
        <option v-for="choice in DELIVERIES" :key="choice" :value="choice">{{ t(`newReleases.delivery.${choice}`) }}</option>
      </select>
    </label>
    <p v-if="checked" class="px-5 py-3 text-xs text-muted-foreground">{{ checked }}</p>
  </div>
</template>
