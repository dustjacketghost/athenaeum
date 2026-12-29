<script setup lang="ts">
import type { BookRequestItem, BookRequestReleaseCheckResult } from '@bookorbit/types'
import { useReleaseCheckLines } from '../composables/useReleaseCheck'

/** Fork: what each book site said the last time a request's release date was looked up. */
const props = defineProps<{ request: BookRequestItem }>()

const { lines } = useReleaseCheckLines(() => props.request)

const DOTS: Record<BookRequestReleaseCheckResult, string> = {
  found: 'bg-success',
  no_date: 'bg-info',
  not_found: 'bg-muted-foreground/60',
  failed: 'bg-warning',
}
</script>

<template>
  <ul v-if="lines.length" class="mt-2 grid gap-1 text-xs text-muted-foreground" data-testid="request-release-check">
    <li v-for="line in lines" :key="line.provider" class="flex items-start gap-1.5">
      <span class="mt-[5px] size-1.5 shrink-0 rounded-full" :class="DOTS[line.result]" aria-hidden="true" />
      <span class="min-w-0">{{ line.text }}</span>
    </li>
  </ul>
</template>
