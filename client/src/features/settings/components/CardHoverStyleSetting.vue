<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { CardHoverStyle } from '@bookorbit/types'
import { useCardHoverStyle } from '@/features/book/composables/useCardHoverStyle'

const { t } = useI18n()
const { style, saving, setStyle } = useCardHoverStyle()

const options = computed<{ id: CardHoverStyle; label: string }[]>(() => [
  { id: 'dock', label: t('cardHoverStyle.dock') },
  { id: 'classic', label: t('cardHoverStyle.classic') },
])

async function handlePick(next: CardHoverStyle) {
  if (!(await setStyle(next))) toast.error(t('cardHoverStyle.saveFailed'))
}
</script>

<template>
  <div class="settings-row">
    <div>
      <p class="settings-label">{{ t('cardHoverStyle.label') }}</p>
      <p class="settings-hint">{{ t('cardHoverStyle.hint') }}</p>
    </div>
    <div class="flex items-center gap-1 p-1 rounded-lg border border-border bg-muted/50 self-start" data-testid="card-hover-style-control">
      <button
        v-for="opt in options"
        :key="opt.id"
        type="button"
        class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
        :class="style === opt.id ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground hover:text-foreground'"
        :aria-pressed="style === opt.id"
        :disabled="saving"
        :data-style="opt.id"
        @click="handlePick(opt.id)"
      >
        {{ opt.label }}
      </button>
    </div>
  </div>
</template>
