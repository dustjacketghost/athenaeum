<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import SettingsPageHeader from '@/features/settings/SettingsPageHeader.vue'
import StorygraphConnectionCard from '../components/StorygraphConnectionCard.vue'
import StorygraphLinkedBooks from '../components/StorygraphLinkedBooks.vue'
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

const ratingsCard = useTemplateRef('ratingsCard')
const linkedBooks = useTemplateRef('linkedBooks')

function handlePendingChanged() {
  void ratingsCard.value?.reload()
}

function handleLinksChanged() {
  void linkedBooks.value?.reload()
}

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

    <StorygraphRatingsCard v-if="settings?.cookiesConfigured" ref="ratingsCard" @links-changed="handleLinksChanged" />

    <StorygraphSyncProgress v-if="settings?.cookiesConfigured" />
    <StorygraphLinkedBooks v-if="settings?.cookiesConfigured" ref="linkedBooks" @pending-changed="handlePendingChanged" />
  </div>
</template>
