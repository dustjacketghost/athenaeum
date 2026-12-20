<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBookDetailsLayout } from '../context'

/** A description shorter than this fits without folding, so it gets no Continue reading link. */
const FOLD_AFTER_CHARS = 420

/** Fork. The synopsis as book text: serif, a drop cap, folded after a few lines. */
withDefaults(defineProps<{ heading?: string | null }>(), { heading: null })

const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { toggleDescription } = ctx

const plainLength = computed(() => {
  if (!ctx.safeDescription) return 0
  return (new DOMParser().parseFromString(ctx.safeDescription, 'text/html').body.textContent ?? '').trim().length
})
const foldable = computed(() => plainLength.value > FOLD_AFTER_CHARS)
const folded = computed(() => foldable.value && !ctx.descriptionExpanded)
</script>

<template>
  <section :aria-label="t('book.detail.details.synopsis')">
    <h2 v-if="heading" class="mb-3 bd-serif text-2xl italic text-foreground">{{ heading }}</h2>
    <div
      v-if="ctx.book.description"
      :id="`book-${ctx.book.id}-layout-synopsis`"
      data-test="layout-synopsis"
      class="layout-synopsis description-content bd-serif text-[1.0625rem] leading-[1.85] text-foreground"
      :class="{ 'layout-synopsis--folded': folded }"
      v-html="ctx.safeDescription"
    />
    <p v-else class="bd-serif text-base italic text-muted-foreground">{{ t('book.detail.details.noDescription') }}</p>
    <button
      v-if="foldable"
      type="button"
      class="mt-2 text-sm font-medium text-primary hover:underline"
      :aria-controls="`book-${ctx.book.id}-layout-synopsis`"
      :aria-expanded="ctx.descriptionExpanded"
      @click="toggleDescription"
    >
      {{ ctx.descriptionExpanded ? t('book.detail.details.showLess') : t('book.detail.layouts.continueReading') }}
    </button>
  </section>
</template>

<style scoped>
.layout-synopsis::first-letter {
  float: left;
  margin: 0.32rem 0.6rem 0 0;
  font-size: 3.6em;
  font-weight: 600;
  line-height: 0.78;
  color: var(--primary);
}

.layout-synopsis--folded {
  max-height: 11.5em;
  overflow: hidden;
  mask-image: linear-gradient(to bottom, black 70%, transparent);
}
</style>
