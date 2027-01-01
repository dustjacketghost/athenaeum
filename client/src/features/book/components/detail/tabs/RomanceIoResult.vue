<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RomanceIoBookResult } from '@bookorbit/types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatDate, formatNumber } from '@/i18n/formatters'

defineOptions({ inheritAttrs: false })

/** Fork: what Romance.io said about the book, beside the Explicit tick box. */
const props = defineProps<{ result: RomanceIoBookResult | null | undefined }>()

const { t } = useI18n()

const view = computed(() => {
  const result = props.result
  if (!result) return null
  const date = 'checkedAt' in result && result.checkedAt ? shortDate(new Date(result.checkedAt)) : ''
  const withDate = (text: string) => (date ? t('book.detail.editMetadata.romanceIoResult.withDate', { text, date }) : text)
  if (result.state === 'level') {
    return { level: formatNumber(result.level), short: '', phone: result.label, detail: withDate(result.label) }
  }
  const full = t(`book.detail.editMetadata.romanceIoResult.${result.state}.full`)
  return { level: '', short: t(`book.detail.editMetadata.romanceIoResult.${result.state}.short`), phone: full, detail: withDate(full) }
})

function shortDate(date: Date): string {
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return formatDate(date, { month: 'short', day: 'numeric', ...(thisYear ? {} : { year: 'numeric' as const }) })
}
</script>

<template>
  <Tooltip v-if="view">
    <TooltipTrigger as-child>
      <span v-bind="$attrs" class="text-[11px] whitespace-nowrap text-muted-foreground" data-testid="romance-io-result">
        <template v-if="view.level">
          Romance.io
          <span class="font-semibold text-foreground">{{ t('book.detail.editMetadata.romanceIoResult.outOfFive', { level: view.level }) }}</span>
          <!-- A phone has no pointer to show the tooltip with, but has the room. -->
          <span v-if="view.phone" class="sm:sr-only"> · {{ view.phone }}</span>
        </template>
        <template v-else>
          <span class="max-sm:hidden" aria-hidden="true">{{ view.short }}</span>
          <span class="sm:sr-only">{{ view.phone }}</span>
        </template>
      </span>
    </TooltipTrigger>
    <TooltipContent>{{ view.detail }}</TooltipContent>
  </Tooltip>
</template>
