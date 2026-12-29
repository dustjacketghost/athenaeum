<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink, Link2, Loader2, RefreshCw, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBookDetailsLayout } from '../context'
import { useLayoutStorygraphRating } from '../storygraph-rating'

/**
 * Fork. The StoryGraph rows of the more actions menu: check the rating again, or fix a wrong match. The rating's badge
 * in Reviews opens the book, so the open link is only here while there is no badge.
 */
defineProps<{ itemClass: string }>()

const ctx = useBookDetailsLayout()
const storygraph = useLayoutStorygraphRating()
const { t } = useI18n()

const linkOpen = ref(false)
const linkInput = ref('')
const hasBadge = computed(() => ctx.communityRatingBadges.some((badge) => badge.key === 'storygraph'))

function toggleLink() {
  linkOpen.value = !linkOpen.value
  linkInput.value = ''
}

async function handleRefresh() {
  await storygraph.refresh()
}

async function handleCancelLink() {
  await storygraph.cancelLink()
}

async function handleLinkSubmit() {
  const input = linkInput.value.trim()
  if (!input) return
  if (await storygraph.link(input)) linkOpen.value = false
}
</script>

<template>
  <div data-test="layout-storygraph-menu">
    <a
      v-if="storygraph.storygraphUrl && !hasBadge"
      :href="storygraph.storygraphUrl"
      target="_blank"
      rel="noopener noreferrer"
      :class="itemClass"
      data-test="layout-storygraph-open"
    >
      <ExternalLink class="size-3.5 shrink-0" aria-hidden="true" />
      {{ t('book.detail.details.openIn', { provider: 'StoryGraph' }) }}
    </a>
    <button type="button" :class="itemClass" :disabled="storygraph.working" data-test="layout-storygraph-check" @click="handleRefresh">
      <Loader2 v-if="storygraph.working" class="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
      <RefreshCw v-else class="size-3.5 shrink-0" aria-hidden="true" />
      {{ t('book.detail.layouts.checkStorygraph') }}
      <span class="ms-auto ps-3 text-xs text-muted-foreground tabular-nums" data-test="layout-storygraph-status">{{ storygraph.label }}</span>
    </button>
    <button
      type="button"
      :class="itemClass"
      :disabled="storygraph.working"
      :aria-expanded="linkOpen"
      data-test="layout-storygraph-fix"
      @click="toggleLink"
    >
      <Link2 class="size-3.5 shrink-0" aria-hidden="true" />
      {{ t('book.detail.layouts.fixStorygraphMatch') }}
    </button>
    <div v-if="linkOpen" class="flex items-center gap-1.5 px-2 pb-1.5 pt-1">
      <input
        v-model="linkInput"
        type="url"
        :placeholder="t('book.detail.layouts.storygraphLinkPlaceholder')"
        :aria-label="t('book.detail.layouts.storygraphLinkPlaceholder')"
        class="h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
        data-test="layout-storygraph-link"
        @keydown.enter="handleLinkSubmit"
      />
      <Button size="sm" type="button" :disabled="storygraph.working || !linkInput.trim()" @click="handleLinkSubmit">
        {{ t('common.save') }}
      </Button>
    </div>
    <div v-if="storygraph.error" class="flex max-w-64 items-center gap-1 px-2 pb-1.5 text-xs">
      <p :role="storygraph.waiting ? 'status' : 'alert'" :class="storygraph.waiting ? 'text-muted-foreground' : 'text-destructive'">
        {{ storygraph.error }}
      </p>
      <Tooltip v-if="storygraph.pendingLink">
        <TooltipTrigger as-child>
          <button
            type="button"
            aria-label="Forget this link"
            class="ms-auto inline-grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            :disabled="storygraph.working"
            data-test="layout-storygraph-forget"
            @click="handleCancelLink"
          >
            <X class="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Forget this link</TooltipContent>
      </Tooltip>
    </div>
  </div>
</template>
