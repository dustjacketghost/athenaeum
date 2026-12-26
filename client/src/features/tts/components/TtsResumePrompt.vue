<script setup lang="ts">
import { computed, ref } from 'vue'
import { Play, Trash2, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const props = withDefaults(
  defineProps<{
    chapterIndex: number | null
    clearing?: boolean
  }>(),
  {
    clearing: false,
  },
)
const emit = defineEmits<{ resume: []; playFromHere: []; clearSavedPosition: []; cancel: [] }>()
const confirmClear = ref(false)

const { t } = useI18n()

const detail = computed(() =>
  props.chapterIndex === null ? t('tts.resume.description') : t('tts.resume.descriptionWithChapter', { chapter: props.chapterIndex + 1 }),
)

function handleResume() {
  emit('resume')
}

function handlePlayFromHere() {
  emit('playFromHere')
}

function handleClearSavedPosition() {
  confirmClear.value = false
  emit('clearSavedPosition')
}

function handleRequestClearSavedPosition() {
  confirmClear.value = true
}

function handleCancelClearSavedPosition() {
  confirmClear.value = false
}

function handleCancel() {
  confirmClear.value = false
  emit('cancel')
}
</script>

<template>
  <div
    class="mx-auto flex min-h-13 w-fit max-w-full items-center gap-1 rounded-full border border-border bg-popover py-2 ps-4 pe-2 text-popover-foreground shadow-xl"
  >
    <template v-if="confirmClear">
      <span class="me-2 min-w-0 truncate text-sm font-semibold">{{ t('tts.resume.clearSavedPosition') }}</span>
      <Button size="sm" variant="ghost" class="rounded-full" @click="handleCancelClearSavedPosition">{{ t('common.cancel') }}</Button>
      <Button size="sm" variant="destructive" class="rounded-full" @click="handleClearSavedPosition">{{ t('tts.resume.confirmClear') }}</Button>
    </template>
    <template v-else>
      <span class="me-2 flex min-w-0 flex-col leading-tight">
        <span class="truncate text-sm font-semibold">{{ t('tts.resume.title') }}</span>
        <span class="truncate text-xs text-muted-foreground">{{ detail }}</span>
      </span>
      <Button size="sm" class="me-1 rounded-full" @click="handleResume">{{ t('tts.resume.resume') }}</Button>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon" variant="ghost" class="size-8 rounded-full" :aria-label="t('tts.resume.startHere')" @click="handlePlayFromHere">
            <Play class="size-4" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('tts.resume.startHere') }}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            size="icon"
            variant="destructive-ghost"
            class="size-8 rounded-full"
            :disabled="clearing"
            :aria-label="clearing ? t('tts.resume.clearing') : t('tts.resume.clearSavedPosition')"
            @click="handleRequestClearSavedPosition"
          >
            <Trash2 class="size-4" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('tts.resume.clearSavedPosition') }}</TooltipContent>
      </Tooltip>
      <Button
        size="icon"
        variant="ghost"
        class="size-8 rounded-full text-muted-foreground"
        :aria-label="t('tts.resume.dismiss')"
        @click="handleCancel"
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </template>
  </div>
</template>
