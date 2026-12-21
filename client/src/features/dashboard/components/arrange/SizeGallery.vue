<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check } from '@lucide/vue'
import type { DashboardCardSize } from '@bookorbit/types'

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { BENTO_ROW, BENTO_ROW_GAP } from '../../lib/bento'
import type { DashboardCardType } from '../../lib/board-order'
import { WIDGET_ICONS } from '../../lib/widget-icons'
import { WIDGET_ACTION } from '../../lib/widget-actions'
import { WIDGET_GAP } from '../../lib/widget-rows'
import { CARD_SHAPES, WIDGET_SIZES } from '../../lib/widget-sizes'
import WidgetSized from '../WidgetSized.vue'

/** Fork: every size a card comes in, each drawn live, to pick one from. */
const props = defineProps<{
  type: DashboardCardType
  name: string
  size: DashboardCardSize
  widget: Component
  widgetProps: Record<string, unknown>
  /** How wide one grid column is on the page, so each size is drawn as it would stand there. */
  columnWidth: number
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ choose: [size: DashboardCardSize] }>()

const SCALE = 0.5

const { t } = useI18n()

const options = computed(() =>
  WIDGET_SIZES[props.type].map((size) => {
    const { columns, rows } = CARD_SHAPES[size]
    const width = columns * props.columnWidth + (columns - 1) * WIDGET_GAP
    const height = rows * BENTO_ROW + (rows - 1) * BENTO_ROW_GAP
    return { size, columns, rows, width, height }
  }),
)

function choose(size: DashboardCardSize) {
  emit('choose', size)
}

function handleDone() {
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="bottom" hide-close class="max-h-[85vh] gap-0 rounded-t-2xl p-0">
      <SheetHeader class="flex-row items-center gap-2.5 space-y-0 border-b border-border px-5 py-3.5">
        <component :is="WIDGET_ICONS[props.type]" :size="18" class="shrink-0 text-primary" aria-hidden="true" />
        <SheetTitle class="text-base font-semibold">{{ t('dashboard.arrange.sizeOf', { name: props.name }) }}</SheetTitle>
        <SheetDescription class="sr-only">{{ t('dashboard.arrange.sizeOf', { name: props.name }) }}</SheetDescription>
        <button type="button" :class="[WIDGET_ACTION, 'ms-auto']" @click="handleDone">
          <Check :size="14" aria-hidden="true" />
          {{ t('dashboard.arrange.done') }}
        </button>
      </SheetHeader>

      <div
        role="radiogroup"
        :aria-label="t('dashboard.arrange.sizeOf', { name: props.name })"
        class="flex flex-wrap items-end gap-4 overflow-y-auto p-5"
      >
        <button
          v-for="option in options"
          :key="option.size"
          type="button"
          role="radio"
          :aria-checked="option.size === props.size"
          :data-size="option.size"
          class="flex flex-col gap-2.5 rounded-xl border p-3 text-start transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :class="option.size === props.size ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50'"
          @click="choose(option.size)"
        >
          <span
            class="relative block overflow-hidden rounded-[9px]"
            :style="{ width: `${option.width * SCALE}px`, height: `${option.height * SCALE}px` }"
          >
            <span
              inert
              class="pointer-events-none absolute top-0 left-0 block origin-top-left"
              :style="{ width: `${option.width}px`, height: `${option.height}px`, transform: `scale(${SCALE})` }"
            >
              <WidgetSized :size="option.size">
                <component :is="props.widget" v-bind="props.widgetProps" />
              </WidgetSized>
            </span>
          </span>
          <span class="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span
              class="inline-grid gap-0.5"
              :style="{ gridTemplateColumns: `repeat(${option.columns}, 6px)`, gridAutoRows: '6px' }"
              aria-hidden="true"
            >
              <span v-for="cell in option.columns * option.rows" :key="cell" class="rounded-[1.5px] bg-primary" />
            </span>
            {{ t(`dashboard.arrange.sizes.${option.size}`) }}
            <Check v-if="option.size === props.size" :size="14" class="ms-auto text-primary" aria-hidden="true" />
          </span>
        </button>
      </div>
    </SheetContent>
  </Sheet>
</template>
