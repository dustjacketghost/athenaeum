<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { AlertCircle, Loader2, RefreshCw, Star, XCircle } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useStorygraphRatings } from '../composables/useStorygraphRatings'

const { status, busy, error, load, setEnabled, start, cancel } = useStorygraphRatings()

onMounted(load)

const enabled = computed(() => status.value?.enabled ?? true)
const running = computed(() => status.value?.running === true)
const run = computed(() => status.value?.run ?? null)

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
  const when = new Date(current.finishedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return `Last check ${when}: ${progressLabel.value}`
})

const stopLabel = computed(() => {
  switch (run.value?.stoppedReason) {
    case 'session_expired':
      return 'StoryGraph signed you out. Paste fresh cookies above, then check again.'
    case 'blocked':
      return 'StoryGraph turned the requests away. It tries again tomorrow.'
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
    <p v-if="error" class="flex items-center gap-1 text-xs text-destructive">
      <AlertCircle class="size-3.5 shrink-0" />
      {{ error }}
    </p>
  </div>
</template>
