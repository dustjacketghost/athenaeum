<script setup lang="ts">
import { computed, ref } from 'vue'
import { ExternalLink, Link2, Loader2, RefreshCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useStorygraphBookRating } from '../composables/useStorygraphBookRating'

const props = defineProps<{ bookId: number }>()
const emit = defineEmits<{ changed: [] }>()

const bookIdRef = computed(() => props.bookId)
const { state, visible, label, storygraphUrl, working, error, refresh, link } = useStorygraphBookRating(bookIdRef, handleRatingChanged)

const linkOpen = ref(false)
const linkInput = ref('')
const iconButton =
  'inline-grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50'

function handleRatingChanged() {
  emit('changed')
}

async function handleRefresh() {
  await refresh()
}

function handleLinkOpenChange(open: boolean) {
  linkOpen.value = open
  if (open) linkInput.value = ''
}

async function handleLinkSubmit() {
  const input = linkInput.value.trim()
  if (!input) return
  if (await link(input)) linkOpen.value = false
}
</script>

<template>
  <div v-if="visible" class="min-w-0">
    <dt class="text-[10px] uppercase tracking-wider font-medium text-muted-foreground">StoryGraph rating</dt>
    <dd class="mt-0.5 flex flex-wrap items-center gap-1.5">
      <span class="text-sm" :class="state?.rating === null ? 'text-muted-foreground' : 'font-medium tabular-nums'">{{ label }}</span>
      <Tooltip v-if="storygraphUrl">
        <TooltipTrigger as-child>
          <a :href="storygraphUrl" target="_blank" rel="noopener noreferrer" :class="iconButton" aria-label="Open on StoryGraph">
            <ExternalLink class="size-3.5" />
          </a>
        </TooltipTrigger>
        <TooltipContent>Open on StoryGraph</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <button type="button" :class="iconButton" :disabled="working" aria-label="Check StoryGraph now" @click="handleRefresh">
            <Loader2 v-if="working" class="size-3.5 animate-spin" />
            <RefreshCw v-else class="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Check StoryGraph now</TooltipContent>
      </Tooltip>
      <Popover :open="linkOpen" @update:open="handleLinkOpenChange">
        <Tooltip>
          <TooltipTrigger as-child>
            <PopoverTrigger as-child>
              <button type="button" :class="iconButton" :disabled="working" aria-label="Wrong book? Paste its StoryGraph link">
                <Link2 class="size-3.5" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>Wrong book? Paste its StoryGraph link</TooltipContent>
        </Tooltip>
        <PopoverContent align="start" class="w-80 max-w-[90vw] space-y-2 p-3">
          <input
            v-model="linkInput"
            type="url"
            placeholder="https://app.thestorygraph.com/books/..."
            aria-label="StoryGraph book link"
            class="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            @keydown.enter="handleLinkSubmit"
          />
          <div class="flex justify-end">
            <Button size="sm" type="button" :disabled="working || !linkInput.trim()" @click="handleLinkSubmit">
              <Loader2 v-if="working" class="size-3.5 animate-spin" />
              Use this book
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <span v-if="error" class="basis-full text-xs text-destructive">{{ error }}</span>
    </dd>
  </div>
</template>
