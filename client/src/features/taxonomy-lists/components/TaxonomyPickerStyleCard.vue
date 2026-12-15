<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LayoutGrid, PanelRight } from '@lucide/vue'
import type { TaxonomyPickerStyle } from '@bookorbit/types'
import { PICKER_STYLES, usePickerStyle } from '../composables/usePickerStyle'

const { t } = useI18n()
const { style } = usePickerStyle()

function choose(next: TaxonomyPickerStyle) {
  style.value = next
}
</script>

<template>
  <section class="rounded-lg border border-border bg-card px-4 py-3.5 md:px-5 md:py-4" data-testid="taxonomy-picker-style">
    <p class="settings-label">{{ t('taxonomyLists.picker.style.title') }}</p>
    <p class="settings-hint">{{ t('taxonomyLists.picker.style.hint') }}</p>
    <div class="mt-3 grid gap-2 sm:grid-cols-2">
      <button
        v-for="option in PICKER_STYLES"
        :key="option"
        type="button"
        class="flex items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        :class="style === option ? 'border-primary bg-primary/8' : 'border-border hover:border-muted-foreground/40'"
        :aria-pressed="style === option"
        :data-testid="`taxonomy-picker-style-${option}`"
        @click="choose(option)"
      >
        <LayoutGrid
          v-if="option === 'panel'"
          class="mt-0.5 size-4 shrink-0"
          :class="style === option ? 'text-primary' : 'text-muted-foreground'"
          aria-hidden="true"
        />
        <PanelRight v-else class="mt-0.5 size-4 shrink-0" :class="style === option ? 'text-primary' : 'text-muted-foreground'" aria-hidden="true" />
        <span>
          <span class="block text-xs font-semibold" :class="style === option ? 'text-primary' : 'text-foreground'">{{
            t(`taxonomyLists.picker.style.${option}`)
          }}</span>
          <span class="block text-xs text-muted-foreground">{{ t(`taxonomyLists.picker.style.${option}Hint`) }}</span>
        </span>
      </button>
    </div>
  </section>
</template>
