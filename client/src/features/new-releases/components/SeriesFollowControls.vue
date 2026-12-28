<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SeriesSiteIds } from '@bookorbit/types'

import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useReleaseFollow } from '../composables/useReleaseFollow'
import FollowToggleButton from './FollowToggleButton.vue'

const props = defineProps<{
  name: string
  author: string | null
  seriesId: number | null
  siteIds: SeriesSiteIds
  /** The user's New Releases setting already requests new books of every series they follow. */
  allSeries: boolean
  canRequest: boolean
}>()

const { t } = useI18n()
const labelId = useId()
const { allowed, follow, following, loading, busy, toggle, setAutoRequest } = useReleaseFollow(
  'series',
  () => props.name,
  () => ({
    ...(props.seriesId ? { seriesId: props.seriesId } : {}),
    ...(props.author ? { author: props.author } : {}),
    ...props.siteIds,
  }),
)

const disabled = computed(() => loading.value || busy.value)
/** Switching one series off would change nothing while the setting covers them all. */
const covered = computed(() => following.value && props.allSeries)
const autoRequest = computed(() => covered.value || follow.value?.autoRequest === true)

function handleToggle() {
  void toggle()
}

function handleAutoRequest(value: boolean) {
  void setAutoRequest(value)
}
</script>

<template>
  <div v-if="allowed" class="flex flex-wrap items-center gap-x-4 gap-y-2">
    <FollowToggleButton kind="series" :name="name" :following="following" :busy="busy" :disabled="disabled" @toggle="handleToggle" />
    <div v-if="canRequest" class="flex items-center gap-2" :title="covered ? t('newReleases.autoRequest.allSeries') : undefined">
      <ToggleSwitch
        :model-value="autoRequest"
        :disabled="disabled || covered"
        :aria-labelledby="labelId"
        data-testid="series-auto-request"
        @update:model-value="handleAutoRequest"
      />
      <span :id="labelId" class="text-sm text-foreground">
        {{ following ? t('newReleases.autoRequest.label') : t('newReleases.autoRequest.followLabel') }}
      </span>
    </div>
  </div>
</template>
