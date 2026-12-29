<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoaderCircle } from '@lucide/vue'
import { normalizeDescriptionHtml } from '@/features/book/lib/description-html'

/** Fork: a book's whole summary, with the formatting its site gave it. */
const props = defineProps<{ text?: string | null; loading?: boolean }>()
const { t } = useI18n()
const html = computed(() => normalizeDescriptionHtml(props.text))
const formatted = computed(() => /<(p|br|ul|ol|li)\b/i.test(html.value ?? ''))
</script>

<template>
  <p v-if="loading" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
    <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{ t('common.loading') }}
  </p>
  <!-- eslint-disable vue/no-v-html -- sanitised by normalizeDescriptionHtml -->
  <div
    v-else-if="html"
    class="description-content leading-relaxed break-words"
    :class="!formatted && 'whitespace-pre-line'"
    data-testid="discover-sheet-summary"
    v-html="html"
  />
  <!-- eslint-enable vue/no-v-html -->
</template>
