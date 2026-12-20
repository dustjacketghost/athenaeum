<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { MIN_CARD_SPAN } from '../../lib/widget-rows'

/** Fork: a handle on a card's edge that makes it narrower or wider, a span step at a time. */
const props = defineProps<{ name: string; span: number; max: number }>()
const emit = defineEmits<{ resize: [span: number] }>()

const { t } = useI18n()

let start: { x: number; span: number; step: number; direction: 1 | -1 } | null = null

function clamp(span: number): number {
  return Math.min(props.max, Math.max(MIN_CARD_SPAN, span))
}

function isRtl(element: HTMLElement): boolean {
  return getComputedStyle(element).direction === 'rtl'
}

function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  const handle = event.currentTarget as HTMLElement
  const card = handle.closest<HTMLElement>('[data-block-key]')
  const span = clamp(props.span)
  // The card's width follows its neighbours as rows even out, so one step is measured once, at the start.
  start = { x: event.clientX, span, step: Math.max(24, (card?.offsetWidth ?? 0) / span), direction: isRtl(handle) ? -1 : 1 }
  handle.setPointerCapture(event.pointerId)
  event.preventDefault()
}

function handlePointerMove(event: PointerEvent) {
  if (!start) return
  const next = clamp(start.span + Math.round(((event.clientX - start.x) * start.direction) / start.step))
  if (next !== props.span) emit('resize', next)
}

function handlePointerEnd(event: PointerEvent) {
  if (!start) return
  start = null
  const handle = event.currentTarget as HTMLElement
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId)
}

function handleKeydown(event: KeyboardEvent) {
  const wider = isRtl(event.currentTarget as HTMLElement) ? 'ArrowLeft' : 'ArrowRight'
  const narrower = wider === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'
  let next: number
  if (event.key === wider) next = props.span + 1
  else if (event.key === narrower) next = props.span - 1
  else if (event.key === 'Home') next = MIN_CARD_SPAN
  else if (event.key === 'End') next = props.max
  else return
  event.preventDefault()
  event.stopPropagation()
  const clamped = clamp(next)
  if (clamped !== props.span) emit('resize', clamped)
}
</script>

<template>
  <div
    role="separator"
    tabindex="0"
    data-no-drag
    aria-orientation="vertical"
    :aria-label="t('dashboard.arrange.resize', { name: props.name })"
    :aria-valuemin="MIN_CARD_SPAN"
    :aria-valuemax="props.max"
    :aria-valuenow="clamp(props.span)"
    :title="t('dashboard.arrange.resizeHint')"
    class="group/resize absolute inset-y-0 -end-2.5 z-10 grid w-5 cursor-ew-resize touch-none place-items-center rounded-full focus-visible:outline-none"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerEnd"
    @pointercancel="handlePointerEnd"
    @keydown="handleKeydown"
  >
    <span
      class="h-12 w-1.5 rounded-full bg-primary/50 shadow-sm transition-[background-color,height] group-hover/resize:h-16 group-hover/resize:bg-primary group-focus-visible/resize:h-16 group-focus-visible/resize:bg-primary group-focus-visible/resize:ring-2 group-focus-visible/resize:ring-ring"
      aria-hidden="true"
    />
  </div>
</template>
