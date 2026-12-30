<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatPercent } from '@/i18n/formatters'

const props = defineProps<{
  /** 0 to 100; null while the write waits its turn. */
  percent: number | null
  compact: boolean
  /** The percent is of an earlier write this one has to wait for. */
  waiting?: boolean
}>()

const { t } = useI18n()

const label = computed(() => {
  if (props.percent === null || (props.waiting && props.percent >= 100)) return t('book.detail.chapters.writeFiles.waiting')
  if (props.percent >= 100) return t('book.detail.chapters.writeFiles.finishing')
  const percent = formatPercent(props.percent / 100)
  if (props.compact) return percent
  return props.waiting ? t('book.detail.chapters.writeFiles.waitingPercent', { percent }) : t('book.detail.chapters.writeFiles.progress', { percent })
})
const clipPath = computed(() => `inset(0 ${100 - (props.percent ?? 0)}% 0 0)`)
</script>

<template>
  <div
    class="overflow-hidden rounded-md bg-foreground/15 font-semibold tabular-nums text-foreground"
    :class="compact ? 'text-xs' : 'text-sm'"
    role="progressbar"
    :aria-label="waiting ? t('book.detail.chapters.writeFiles.earlierWrite') : t('book.detail.chapters.writeFiles.writing')"
    :aria-valuenow="percent ?? undefined"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuetext="label"
  >
    <span class="absolute inset-0 flex items-center justify-center">{{ label }}</span>
    <span
      class="write-fill absolute inset-0 flex items-center justify-center bg-primary text-primary-foreground transition-[clip-path] duration-1000 ease-linear motion-reduce:transition-none"
      :style="{ clipPath }"
      aria-hidden="true"
    >
      {{ label }}
    </span>
  </div>
</template>

<style scoped>
/* The ombre themes' second button hue, where there is one. */
.write-fill {
  background-image: linear-gradient(90deg, var(--primary), var(--ct-primary-2, var(--primary)));
}
</style>
