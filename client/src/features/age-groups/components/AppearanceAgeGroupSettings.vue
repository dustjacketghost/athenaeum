<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AGE_GROUP_BADGE_MODES,
  AGE_GROUP_COVER_MODES,
  useAgeGroupDisplay,
  type AgeGroupBadgeMode,
  type AgeGroupCoverMode,
} from '../composables/useAgeGroupDisplay'
import { useAgeGroups } from '../composables/useAgeGroups'
import AgeGroupBadge from './AgeGroupBadge.vue'

const { t } = useI18n()
const { badgeMode, coverMode } = useAgeGroupDisplay()
const { ageGroups, ensureLoaded } = useAgeGroups()
onMounted(ensureLoaded)

const sample = computed(() => ageGroups.value[Math.min(1, ageGroups.value.length - 1)] ?? null)

function setBadgeMode(mode: AgeGroupBadgeMode) {
  badgeMode.value = mode
}

function setCoverMode(mode: AgeGroupCoverMode) {
  coverMode.value = mode
}
</script>

<template>
  <div class="divide-y divide-border overflow-hidden rounded-lg border border-border" data-testid="age-group-display-settings">
    <div class="bg-card px-4 py-3.5 md:px-5 md:py-4">
      <p class="settings-label">{{ t('ageGroups.display.badge.title') }}</p>
      <p class="settings-hint">{{ t('ageGroups.display.badge.hint') }}</p>
      <div class="mt-3 grid gap-2 sm:grid-cols-3">
        <button
          v-for="mode in AGE_GROUP_BADGE_MODES"
          :key="mode"
          type="button"
          class="flex flex-col items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :class="badgeMode === mode ? 'border-primary bg-primary/8' : 'border-border hover:border-muted-foreground/40'"
          :aria-pressed="badgeMode === mode"
          :data-testid="`age-group-badge-mode-${mode}`"
          @click="setBadgeMode(mode)"
        >
          <span class="text-xs font-semibold" :class="badgeMode === mode ? 'text-primary' : 'text-foreground'">{{
            t(`ageGroups.display.mode.${mode}`)
          }}</span>
          <AgeGroupBadge v-if="sample" :age-group-id="sample.id" :mode="mode" :tooltip="false" />
        </button>
      </div>
    </div>
    <div class="bg-card px-4 py-3.5 md:px-5 md:py-4">
      <p class="settings-label">{{ t('ageGroups.display.cover.title') }}</p>
      <p class="settings-hint">{{ t('ageGroups.display.cover.hint') }}</p>
      <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          v-for="mode in AGE_GROUP_COVER_MODES"
          :key="mode"
          type="button"
          class="rounded-md border px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :class="coverMode === mode ? 'border-primary bg-primary/8 text-primary' : 'border-border text-foreground hover:border-muted-foreground/40'"
          :aria-pressed="coverMode === mode"
          :data-testid="`age-group-cover-mode-${mode}`"
          @click="setCoverMode(mode)"
        >
          {{ t(`ageGroups.display.mode.${mode}`) }}
        </button>
      </div>
    </div>
  </div>
</template>
