<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onMounted, onUnmounted } from 'vue'
import { ChevronRight } from '@lucide/vue'
import SettingsPageHeader from '@/features/settings/SettingsPageHeader.vue'
import StorygraphConnectionCard from '../components/StorygraphConnectionCard.vue'
import StorygraphRatingsCard from '../components/StorygraphRatingsCard.vue'
import StorygraphSyncProgress from '../components/StorygraphSyncProgress.vue'
import { useStorygraphSettings } from '../composables/useStorygraphSettings'
import { useStorygraphSync } from '../composables/useStorygraphSync'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), {
  embedded: false,
})
const { t } = useI18n()

const { settings } = useStorygraphSettings()
const { fetchStatus, stopSyncTracking } = useStorygraphSync()

onMounted(async () => {
  await fetchStatus()
})

onUnmounted(() => {
  stopSyncTracking()
})
</script>

<template>
  <div class="space-y-6">
    <SettingsPageHeader
      v-if="!props.embedded"
      :title="t('settings.integrations.tabs.storygraph')"
      :subtitle="t('settings.integrations.providerSubtitles.storygraph')"
    />

    <StorygraphConnectionCard />

    <StorygraphRatingsCard v-if="settings?.cookiesConfigured" />

    <StorygraphSyncProgress v-if="settings?.cookiesConfigured" />
    <RouterLink
      v-if="settings?.cookiesConfigured"
      :to="{ name: 'tools-linked-books', query: { site: 'storygraph' } }"
      class="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium shadow-xs transition-colors hover:bg-muted md:px-5"
    >
      {{ t('tools.header.linkedBooks') }}
      <ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
    </RouterLink>
  </div>
</template>
