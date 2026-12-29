<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw } from '@lucide/vue'
import type { BookRequestItem } from '@bookorbit/types'
import { useReleaseCheckLines } from '../composables/useReleaseCheck'

/** Fork: asks the book sites for one request's release date again. Hovering lists what each said last time. */
const props = defineProps<{
  request: BookRequestItem
  busy: boolean
}>()

const emit = defineEmits<{ check: [request: BookRequestItem] }>()

const { t } = useI18n()
const { lines } = useReleaseCheckLines(() => props.request)

const label = computed(() =>
  t('bookRequests.releaseCheck.label', { title: `${props.request.title} (${t(`bookRequests.mediaKind.${props.request.mediaKind}`)})` }),
)
const hint = computed(() => [t('bookRequests.releaseCheck.button'), ...lines.value.map((line) => line.text)].join('\n'))

// `busy` also covers the row's other actions, which must not spin this icon.
const asked = ref(false)
const checking = computed(() => asked.value && props.busy)
watch(
  () => props.busy,
  (busy) => {
    if (!busy) asked.value = false
  },
)

function handleClick() {
  asked.value = true
  emit('check', props.request)
}
</script>

<template>
  <button
    type="button"
    class="inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
    :disabled="busy"
    :title="hint"
    :aria-label="label"
    @click="handleClick"
  >
    <RefreshCw :size="13" :class="{ 'animate-spin': checking }" aria-hidden="true" />
  </button>
</template>
