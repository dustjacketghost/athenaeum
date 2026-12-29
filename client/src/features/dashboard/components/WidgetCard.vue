<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw } from '@lucide/vue'
import type { CoverMedium } from '@bookorbit/types'

import { useCoverVersions } from '@/features/book/composables/useCoverVersions'
import { useWidgetSize } from '../composables/useWidgetSize'
import { WIDGET_ICONS } from '../lib/widget-icons'
import type { DashboardCardType } from '../lib/board-order'

const props = withDefaults(
  defineProps<{
    type: DashboardCardType
    title: string
    /** Stands in for the title where a narrow card has no room for it beside what the header says. */
    shortTitle?: string
    loading?: boolean
    error?: boolean
    /** Shown in place of the body when there is nothing to draw. */
    empty?: string | null
    skeleton?: 'book' | 'rows' | 'covers'
    /** The book whose colours light the card. */
    glow?: { bookId: number; hasCover: boolean; coverVersion?: string } | null
    /** Fork: the cover the glow is taken from, the one the card shows. */
    glowMedium?: CoverMedium
  }>(),
  { shortTitle: undefined, loading: false, error: false, empty: null, skeleton: 'book', glow: null, glowMedium: undefined },
)
const emit = defineEmits<{ retry: [] }>()

/** Fork: `line` is what a slim card shows, in one line beside the card's icon. */
defineSlots<{ default?: () => unknown; side?: () => unknown; line?: () => unknown }>()

const { t } = useI18n()
const { coverUrl } = useCoverVersions()
const titleId = useId()
const icon = computed(() => WIDGET_ICONS[props.type])
const { isLine, isSized } = useWidgetSize()

const state = computed(() => {
  if (props.loading) return 'loading'
  if (props.error) return 'error'
  return props.empty ? 'empty' : 'ready'
})
const glowSrc = computed(() =>
  state.value === 'ready' && props.glow?.hasCover ? coverUrl(props.glow.bookId, 'thumbnail', props.glow.coverVersion, props.glowMedium) : null,
)

function handleRetry() {
  emit('retry')
}
</script>

<template>
  <section
    :aria-labelledby="titleId"
    :aria-busy="state === 'loading'"
    class="group/card @container relative isolate flex min-w-0 overflow-hidden rounded-2xl border border-primary/40 bg-card/30 shadow-sm backdrop-blur-[1px]"
    :class="[isSized ? 'h-full' : 'h-55', isLine ? 'items-center gap-3 px-4' : 'flex-col px-4 pt-3.5 pb-4']"
  >
    <span v-if="glowSrc" class="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden="true">
      <img
        :key="glowSrc"
        :src="glowSrc"
        alt=""
        decoding="async"
        class="absolute -inset-[30%] size-[160%] max-w-none object-cover opacity-[0.07] blur-[44px] saturate-150 dark:opacity-[0.17]"
      />
    </span>

    <template v-if="isLine">
      <component :is="icon" :size="16" class="shrink-0 text-primary" aria-hidden="true" />
      <h2 :id="titleId" class="sr-only">{{ title }}</h2>
      <template v-if="state === 'loading'">
        <span role="status" class="sr-only">{{ t('common.loading') }}</span>
        <span class="h-3 flex-1 animate-pulse rounded-sm bg-muted" aria-hidden="true" />
      </template>
      <span v-else-if="state === 'error'" role="alert" class="flex min-w-0 flex-1 items-center gap-2 text-[13px] text-muted-foreground">
        <span class="truncate">{{ t('dashboard.common.failedToLoad') }}</span>
        <button
          type="button"
          :aria-label="t('dashboard.common.retry')"
          :title="t('dashboard.common.retry')"
          class="ms-auto grid size-7 shrink-0 place-items-center rounded-lg text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="handleRetry"
        >
          <RefreshCw :size="13" aria-hidden="true" />
        </button>
      </span>
      <p v-else-if="state === 'empty'" class="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{{ empty }}</p>
      <slot v-else name="line" />
    </template>

    <template v-else>
      <header class="mb-3.5 flex h-5 shrink-0 items-center gap-2">
        <component :is="icon" :size="16" class="shrink-0 text-primary" aria-hidden="true" />
        <h2 :id="titleId" class="text-[15px] font-semibold whitespace-nowrap text-foreground">
          <template v-if="shortTitle">
            <span class="@[380px]:hidden">{{ shortTitle }}</span>
            <span class="hidden @[380px]:inline">{{ title }}</span>
          </template>
          <template v-else>{{ title }}</template>
        </h2>
        <div
          v-if="state === 'ready'"
          data-card-side
          class="ms-auto min-w-0 truncate text-[12.5px] has-[button]:overflow-visible tabular-nums text-muted-foreground"
        >
          <slot name="side" />
        </div>
      </header>

      <template v-if="state === 'loading'">
        <span role="status" class="sr-only">{{ t('common.loading') }}</span>
        <div v-if="skeleton === 'book'" class="flex flex-1 gap-5" aria-hidden="true">
          <div class="h-39 w-26 shrink-0 animate-pulse rounded-md bg-muted" />
          <div class="flex flex-1 flex-col gap-3 pt-1">
            <div class="h-5 w-3/4 animate-pulse rounded-sm bg-muted" />
            <div class="h-3.5 w-1/2 animate-pulse rounded-sm bg-muted" />
            <div class="mt-auto h-2 w-full animate-pulse rounded-full bg-muted" />
            <div class="h-8.5 w-24 animate-pulse rounded-[9px] bg-muted" />
          </div>
        </div>
        <div v-else-if="skeleton === 'rows'" class="grid flex-1 content-between" aria-hidden="true">
          <div v-for="row in 3" :key="row" class="flex h-11.5 items-center gap-3">
            <div class="h-11.5 w-7.75 shrink-0 animate-pulse rounded-[3px] bg-muted" />
            <div class="flex-1 space-y-2">
              <div class="h-3 w-2/3 animate-pulse rounded-sm bg-muted" />
              <div class="h-1.5 w-full animate-pulse rounded-full bg-muted" />
            </div>
          </div>
        </div>
        <div v-else class="flex flex-1 gap-2.5" aria-hidden="true">
          <div v-for="cover in 3" :key="cover" class="h-39 flex-1 animate-pulse rounded-md bg-muted" />
        </div>
      </template>

      <div v-else-if="state === 'error'" role="alert" class="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <span>{{ t('dashboard.common.failedToLoad') }}</span>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="handleRetry"
        >
          <RefreshCw :size="13" aria-hidden="true" />
          {{ t('dashboard.common.retry') }}
        </button>
      </div>

      <div v-else-if="state === 'empty'" class="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        <span class="grid size-11 place-items-center rounded-full bg-muted" aria-hidden="true">
          <component :is="icon" :size="18" class="text-muted-foreground" />
        </span>
        <p class="max-w-64 text-[13px] leading-snug text-balance text-muted-foreground">{{ empty }}</p>
      </div>

      <slot v-else />
    </template>
  </section>
</template>
