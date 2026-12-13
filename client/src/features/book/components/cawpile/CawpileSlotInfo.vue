<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Info } from '@lucide/vue'
import type { CawpileSlot, CawpileVariant } from '@bookorbit/types'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

/**
 * Fork: the info button beside a CAWPILE category. A mouse opens it by hovering and a click keeps
 * it open; a tap or the keyboard toggles it, so it works the same on a phone.
 */
const props = defineProps<{
  category: CawpileSlot
  variant: CawpileVariant
  name: string
}>()

const { t } = useI18n()
const contentId = useId()
const open = ref(false)
const byHover = ref(false)
const button = ref<HTMLButtonElement | null>(null)

const key = computed(() => `cawpile.info.${props.variant}.${props.category}`)

function handlePointerEnter(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || open.value) return
  byHover.value = true
  open.value = true
}

function handlePointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || !byHover.value) return
  byHover.value = false
  open.value = false
}

function handleClick() {
  if (byHover.value) {
    byHover.value = false
    return
  }
  open.value = !open.value
}

function handleOpenChange(next: boolean) {
  if (!next) byHover.value = false
  open.value = next
}

function handleOpenAutoFocus(event: Event) {
  event.preventDefault()
}

/** The button toggles on its own click, so a press on it must not count as a click outside. */
function handleInteractOutside(event: Event) {
  const target = event.target as Node | null
  if (target && button.value?.contains(target)) event.preventDefault()
}
</script>

<template>
  <Popover :open="open" @update:open="handleOpenChange">
    <PopoverAnchor as-child>
      <button
        ref="button"
        type="button"
        class="inline-grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors motion-reduce:transition-none hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        :class="open ? 'text-primary' : undefined"
        :aria-label="t('cawpile.info.label', { name })"
        :aria-expanded="open"
        aria-haspopup="dialog"
        :aria-controls="open ? contentId : undefined"
        data-cawpile-info
        @pointerenter="handlePointerEnter"
        @pointerleave="handlePointerLeave"
        @click="handleClick"
      >
        <Info :size="13" aria-hidden="true" />
      </button>
    </PopoverAnchor>
    <PopoverContent
      :id="contentId"
      side="top"
      align="start"
      :side-offset="6"
      :collision-padding="8"
      class="z-[80] w-72 max-w-[calc(100vw-16px)] rounded-lg p-3 text-[12px] leading-[1.45] shadow-lg"
      data-cawpile-info-content
      @open-auto-focus="handleOpenAutoFocus"
      @interact-outside="handleInteractOutside"
    >
      <p class="font-bold text-foreground">{{ name }}</p>
      <p class="mt-1 text-foreground">{{ t(`${key}.meaning`) }}</p>
      <p class="mt-1.5 text-muted-foreground">{{ t(`${key}.rate`) }}</p>
      <p class="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">{{ t('cawpile.info.scale') }}</p>
    </PopoverContent>
  </Popover>
</template>
