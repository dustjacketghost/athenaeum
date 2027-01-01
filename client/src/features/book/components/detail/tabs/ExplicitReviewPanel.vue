<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, CircleAlert, X } from '@lucide/vue'
import type { BookExplicitInfo } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'

const props = defineProps<{
  info: BookExplicitInfo | null
  saving: boolean
}>()

const emit = defineEmits<{ keep: []; remove: [] }>()

const { t } = useI18n()

const summary = computed(() => {
  const spice = props.info?.romanceIo
  return spice ? t('book.detail.editMetadata.explicitReview.romanceIoSpice', { level: formatNumber(spice.level), label: spice.label }) : ''
})

function handleKeep() {
  emit('keep')
}

function handleRemove() {
  emit('remove')
}
</script>

<template>
  <section class="flex-none rounded-xl border border-destructive/35 bg-destructive/5 px-3.5 py-2.5" data-testid="explicit-review">
    <h3 class="flex items-center gap-1.5 text-sm font-bold text-destructive">
      <CircleAlert :size="15" aria-hidden="true" />
      {{ t('book.detail.editMetadata.explicitReview.romanceIoTitle') }}
    </h3>
    <p v-if="summary" class="mt-0.5 text-xs text-muted-foreground">{{ summary }}</p>
    <div class="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
      <Button size="sm" :disabled="saving" @click="handleKeep">
        <Check :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.keep') }}
      </Button>
      <Button size="sm" variant="outline" :disabled="saving" @click="handleRemove">
        <X :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.remove') }}
      </Button>
      <span class="text-xs text-muted-foreground">{{ t('book.detail.editMetadata.explicitReview.romanceIoHint') }}</span>
    </div>
  </section>
</template>
