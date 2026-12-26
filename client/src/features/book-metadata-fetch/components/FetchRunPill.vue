<script setup lang="ts">
import { computed, nextTick, ref, toRef, useId, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { Check, Sparkles, Users, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { formatNumber } from '@/i18n/formatters'
import { useAuth } from '@/features/auth/composables/useAuth'
import type { MetadataCardScope } from '../composables/useMetadataCardDismissal'
import { useFetchRunPill, type FetchRun, type FinishedRun } from '../composables/useFetchRunPill'
import FetchRunCard from './FetchRunCard.vue'

const RING_RADIUS = 15
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

const props = defineProps<{
  kind: MetadataCardScope
  run: FetchRun
  suppressed?: boolean
}>()
const emit = defineEmits<{ openReport: [] }>()

const { t } = useI18n()
const { user } = useAuth()

const root = ref<HTMLElement | null>(null)
const opener = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const hovered = ref(false)
const focused = ref(false)
const held = computed(() => open.value || hovered.value || focused.value)
const gradientId = `fetch-run-ring-${useId()}`

const { visible, working, finished, dismiss, hide } = useFetchRunPill(props.kind, toRef(props, 'run'), {
  userId: computed(() => user.value?.id ?? null),
  suppressed: computed(() => props.suppressed),
  held,
  onFinishSuppressed: announceFinish,
})

const isAuthors = computed(() => props.kind === 'authors')
const icon = computed(() => {
  if (!working.value) return Check
  return isAuthors.value ? Users : Sparkles
})
const title = computed(() => {
  if (isAuthors.value) return working.value ? t('bookMetadataFetch.card.enrichingAuthors') : t('bookMetadataFetch.card.authorEnrichmentFinished')
  return working.value ? t('bookMetadataFetch.card.fetchingMetadata') : t('bookMetadataFetch.card.metadataFetchFinished')
})
const dismissLabel = computed(() =>
  isAuthors.value ? t('bookMetadataFetch.actions.dismissAuthorStatus') : t('bookMetadataFetch.actions.dismissBookStatus'),
)

const counts = computed(() => finished.value ?? { done: props.run.sessionDone, total: props.run.sessionTotal, failed: props.run.failed })
const percent = computed(() => {
  if (!working.value) return 100
  return counts.value.total > 0 ? Math.min(100, (counts.value.done / counts.value.total) * 100) : 0
})
const ringOffset = computed(() => RING_LENGTH * (1 - percent.value / 100))

const progressLabel = computed(() =>
  counts.value.total > 0
    ? t('bookMetadataFetch.label.progress', { done: formatNumber(counts.value.done), total: formatNumber(counts.value.total) })
    : '',
)
const note = computed<{ text: string; tone: string; routine?: boolean } | null>(() => {
  const { queued, processing, waiting, paused } = props.run
  if (!working.value) {
    if (counts.value.failed === 0) return null
    return { text: t('bookMetadataFetch.label.failed', { count: formatNumber(counts.value.failed) }), tone: 'text-destructive' }
  }
  if (paused) return { text: t('bookMetadataFetch.label.paused'), tone: 'text-muted-foreground' }
  if (waiting > 0) return { text: t('bookMetadataFetch.label.rateLimited', { count: formatNumber(waiting) }), tone: 'text-amber-500' }
  return { text: t('bookMetadataFetch.label.remaining', { count: formatNumber(queued + processing) }), tone: 'text-muted-foreground', routine: true }
})
const finishAnnouncement = computed(() => (finished.value ? [title.value, progressLabel.value, note.value?.text].filter(Boolean).join(', ') : ''))
/** The pill's count already says how far along a run is. */
const pillNote = computed(() => (progressLabel.value && note.value?.routine ? null : note.value))

/** Keeps the last name up during the gap between two items. */
const lastItemName = ref<string | null>(null)
watch(
  () => [props.run.currentItemName, working.value] as const,
  ([name, active]) => {
    if (!active) lastItemName.value = null
    else if (name) lastItemName.value = name.trim()
  },
  { immediate: true },
)

onClickOutside(root, handleClickOutside)

watch(visible, (shown) => {
  if (shown) return
  // A removed element never reports the pointer or focus leaving it.
  open.value = false
  hovered.value = false
  focused.value = false
})

function announceFinish({ done, failed }: FinishedRun) {
  if (failed > 0) {
    toast.warning(
      isAuthors.value
        ? t('bookMetadataFetch.toast.authorDoneWithFailures', { done, failed })
        : t('bookMetadataFetch.toast.bookDoneWithFailures', { done, failed }),
    )
    return
  }
  toast.success(isAuthors.value ? t('bookMetadataFetch.toast.authorComplete', { done }) : t('bookMetadataFetch.toast.bookComplete', { done }))
}

function handlePointerEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse' && visible.value) hovered.value = true
}

function handlePointerLeave() {
  hovered.value = false
}

function handleFocusIn() {
  if (visible.value) focused.value = true
}

function handleFocusOut(event: FocusEvent) {
  focused.value = root.value?.contains(event.relatedTarget as Node | null) ?? false
}

function handleOpen() {
  open.value = true
}

function handleClickOutside() {
  open.value = false
}

async function handleCollapse() {
  if (!open.value) return
  open.value = false
  await nextTick()
  opener.value?.focus()
}

function handleDismiss() {
  open.value = false
  dismiss()
}

function handleOpenReport() {
  hide()
  emit('openReport')
}
</script>

<template>
  <span role="status" class="sr-only" :data-testid="`run-announcement-${kind}`">{{ finishAnnouncement }}</span>
  <Transition
    enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
    enter-from-class="translate-y-3 opacity-0"
    leave-active-class="transition duration-300 ease-in motion-reduce:transition-none"
    leave-to-class="translate-y-3 opacity-0"
  >
    <div
      v-if="visible"
      ref="root"
      class="max-w-full"
      :data-testid="`fetch-run-${kind}`"
      @keydown.esc="handleCollapse"
      @pointerenter="handlePointerEnter"
      @pointerleave="handlePointerLeave"
      @focusin="handleFocusIn"
      @focusout="handleFocusOut"
    >
      <FetchRunCard
        v-if="open"
        :kind="kind"
        :run="run"
        :item-name="lastItemName"
        :working="working"
        :title="title"
        :progress-label="progressLabel"
        :percent="percent"
        :note="note"
        :dismiss-label="dismissLabel"
        @dismiss="handleDismiss"
        @open-report="handleOpenReport"
      />
      <div v-else class="flex items-center rounded-full border border-border bg-popover text-popover-foreground shadow-xl">
        <button
          ref="opener"
          type="button"
          class="flex min-w-0 items-center gap-3 rounded-full py-2 ps-2 pe-2 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-expanded="false"
          data-testid="fetch-run-open"
          @click="handleOpen"
        >
          <span class="relative grid size-10 shrink-0 place-items-center" :class="run.paused && working ? 'opacity-50' : ''">
            <svg viewBox="0 0 36 36" class="absolute inset-0 -rotate-90" fill="none" stroke-width="3" aria-hidden="true">
              <defs>
                <linearGradient :id="gradientId">
                  <stop offset="0" class="ring-start" />
                  <stop offset="1" class="ring-end" />
                </linearGradient>
              </defs>
              <circle cx="18" cy="18" :r="RING_RADIUS" class="stroke-muted" />
              <circle
                v-if="percent > 0"
                cx="18"
                cy="18"
                :r="RING_RADIUS"
                class="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
                :stroke="`url(#${gradientId})`"
                stroke-linecap="round"
                :stroke-dasharray="RING_LENGTH"
                :stroke-dashoffset="ringOffset"
              />
            </svg>
            <component :is="icon" class="size-4 text-primary" aria-hidden="true" />
          </span>
          <span class="flex min-w-0 flex-col leading-tight">
            <span class="truncate text-sm font-semibold">{{ title }}</span>
            <span class="flex gap-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              <span v-if="progressLabel">{{ progressLabel }}</span>
              <span v-if="progressLabel && pillNote" aria-hidden="true">·</span>
              <span v-if="pillNote" :class="pillNote.tone">{{ pillNote.text }}</span>
            </span>
          </span>
        </button>
        <button
          type="button"
          class="me-2 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :aria-label="dismissLabel"
          @click="handleDismiss"
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* The ombre themes' second button hue, where there is one. */
.ring-start {
  stop-color: var(--primary);
}
.ring-end {
  stop-color: var(--ct-primary-2, var(--primary));
}
</style>
