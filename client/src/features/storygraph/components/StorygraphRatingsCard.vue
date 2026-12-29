<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { AlertCircle, Clock, Loader2, RefreshCw, Star, XCircle } from '@lucide/vue'
import type { StorygraphRefusal } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useStorygraphRatings } from '../composables/useStorygraphRatings'

const { status, busy, error, load, setEnabled, start, cancel } = useStorygraphRatings()

const emit = defineEmits<{ linksChanged: [] }>()
defineExpose({ reload: load })

onMounted(load)

const enabled = computed(() => status.value?.enabled ?? true)
const running = computed(() => status.value?.running === true)
const run = computed(() => status.value?.run ?? null)

const refusal = computed(() => status.value?.refusal ?? null)
const waitingLinks = computed(() => status.value?.waitingLinks ?? 0)

watch(
  () => status.value?.waitingLinks,
  (next, previous) => {
    if (previous !== undefined && next !== previous) emit('linksChanged')
  },
)

const REFUSAL_LABELS: Record<StorygraphRefusal['reason'], string> = {
  bot_check: "StoryGraph's bot check is blocking requests",
  refused: 'StoryGraph is refusing requests',
  rate_limited: 'StoryGraph says there were too many requests',
  down: 'StoryGraph is having trouble on its side',
  no_answer: 'StoryGraph is not answering',
  signed_out: 'StoryGraph signed you out. Paste fresh cookies above.',
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

const refusalLabel = computed(() => {
  const current = refusal.value
  if (!current) return null
  const reason = REFUSAL_LABELS[current.reason]
  return current.status === null ? reason : `${reason} (code ${current.status})`
})

const refusalTimes = computed(() => {
  const current = refusal.value
  if (!current) return ''
  const parts = [`Since ${formatTime(current.since)}`]
  if (current.lastAnsweredAt) parts.push(`Last worked ${formatTime(current.lastAnsweredAt)}`)
  if (current.nextTryAt) parts.push(`Next try ${formatTime(current.nextTryAt)}`)
  return parts.join(' · ')
})

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`
}

const progressLabel = computed(() => {
  const current = run.value
  if (!current) return ''
  const parts = [`${count(current.processed, 'book', 'books')} checked`, `${current.rated} rated`]
  if (current.noMatch > 0) parts.push(`${current.noMatch} not found`)
  return parts.join(' · ')
})

const lastRunLabel = computed(() => {
  const current = run.value
  if (!current?.finishedAt || running.value) return null
  return `Last check ${formatTime(current.finishedAt)}: ${progressLabel.value}`
})

const stopLabel = computed(() => {
  if (refusal.value) return null
  switch (run.value?.stoppedReason) {
    case 'session_expired':
      return 'StoryGraph signed you out. Paste fresh cookies above, then check again.'
    case 'blocked':
      return 'StoryGraph turned the requests away. It checks again soon.'
    default:
      return null
  }
})

async function handleToggle(value: boolean) {
  await setEnabled(value)
}
</script>

<template>
  <div class="border border-border rounded-lg bg-card px-4 py-4 md:px-5 md:py-5 shadow-xs space-y-3">
    <div class="flex items-center gap-3">
      <Star class="size-5 text-primary shrink-0" />
      <div class="min-w-0 flex-1">
        <p class="font-medium text-sm">Ratings</p>
        <p class="text-xs text-muted-foreground mt-0.5">
          Shows each book's StoryGraph average with its other site ratings. Only reads, even with sync off.
        </p>
      </div>
      <ToggleSwitch aria-label="StoryGraph ratings" :model-value="enabled" :disabled="busy || !status" @update:model-value="handleToggle" />
    </div>

    <div v-if="status && enabled" class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      <div class="min-w-0 space-y-0.5 text-xs text-muted-foreground">
        <p v-if="running" class="flex items-center gap-1.5">
          <Loader2 class="size-3.5 animate-spin" />
          Checking: {{ progressLabel }}
        </p>
        <p v-else-if="lastRunLabel">{{ lastRunLabel }}</p>
        <p>{{ count(status.ratedBooks, 'book', 'books') }} with a StoryGraph rating</p>
        <p v-if="stopLabel && !running" class="flex items-center gap-1 text-destructive">
          <AlertCircle class="size-3.5 shrink-0" />
          {{ stopLabel }}
        </p>
      </div>
      <Button v-if="running" variant="outline" size="sm" type="button" :disabled="busy" @click="cancel">
        <XCircle class="size-3.5" />
        Stop
      </Button>
      <Button v-else size="sm" type="button" :disabled="busy || !status.connected" @click="start">
        <RefreshCw class="size-3.5" />
        Check now
      </Button>
    </div>
    <div v-if="refusal || waitingLinks > 0" class="space-y-0.5 border-t border-border pt-3 text-xs text-muted-foreground">
      <template v-if="refusal">
        <p class="flex items-start gap-1 text-destructive">
          <AlertCircle class="mt-px size-3.5 shrink-0" />
          {{ refusalLabel }}
        </p>
        <p>{{ refusalTimes }}</p>
      </template>
      <p v-if="waitingLinks > 0" class="flex items-center gap-1">
        <Clock class="size-3.5 shrink-0" />
        {{ count(waitingLinks, 'link', 'links') }} waiting to go through
      </p>
    </div>
    <p v-if="error" class="flex items-center gap-1 text-xs text-destructive">
      <AlertCircle class="size-3.5 shrink-0" />
      {{ error }}
    </p>
  </div>
</template>
