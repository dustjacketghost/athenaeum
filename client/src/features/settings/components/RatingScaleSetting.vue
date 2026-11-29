<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { RatingScale } from '@bookorbit/types'
import { useRatingScale } from '@/features/book/composables/useRatingScale'

const { t } = useI18n()
const { scale, saving, setScale } = useRatingScale()

const options = computed<{ id: RatingScale; label: string; hint: string }[]>(() => [
  { id: 'five', label: t('ratingScale.setting.five'), hint: t('ratingScale.setting.fiveHint') },
  { id: 'ten', label: t('ratingScale.setting.ten'), hint: t('ratingScale.setting.tenHint') },
])

async function handlePick(next: RatingScale) {
  if (!(await setScale(next))) toast.error(t('ratingScale.setting.saveFailed'))
}
</script>

<template>
  <div class="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-center md:justify-between md:px-5 md:py-4 bg-card">
    <div class="min-w-0">
      <p class="settings-label">{{ t('ratingScale.setting.label') }}</p>
      <p class="settings-hint md:whitespace-normal">{{ t('ratingScale.setting.hint') }}</p>
    </div>
    <div class="grid w-full gap-1 rounded-lg border border-border bg-muted/50 p-1 sm:w-auto sm:grid-cols-2" data-testid="rating-scale-control">
      <button
        v-for="opt in options"
        :key="opt.id"
        type="button"
        class="flex min-w-0 flex-col rounded-md px-3 py-1.5 text-left text-xs font-medium transition-colors"
        :class="scale === opt.id ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground hover:text-foreground'"
        :aria-pressed="scale === opt.id"
        :disabled="saving"
        :data-scale="opt.id"
        @click="handlePick(opt.id)"
      >
        <span class="block truncate">{{ opt.label }}</span>
        <span class="block truncate text-[10px] font-normal opacity-75">{{ opt.hint }}</span>
      </button>
    </div>
  </div>
</template>
