<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, RotateCw } from '@lucide/vue'
import type { SceneSkipPassages } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatPercent } from '@/i18n/formatters'
import { fetchSceneSkipPassages } from '../api/scene-skip.api'
import { sceneReaderLink } from '../lib/scene-reader-link'

/** Fork: the scenes a scan found, folded out of the book page's Scene skip card. */
const props = defineProps<{ bookId: number; fileId: number | null }>()

const { t } = useI18n()
const passages = ref<SceneSkipPassages | null>(null)
const failed = ref(false)

const rows = computed(() => {
  const current = passages.value
  if (!current) return []
  return current.passages.map((passage) => ({
    chapter: passage.chapter ?? t('book.detail.editMetadata.explicitReview.noChapter'),
    percent: formatPercent(passage.percent / 100),
    first: passage.first,
    link: sceneReaderLink(props.bookId, current.fileId, passage),
  }))
})

async function load() {
  failed.value = false
  try {
    passages.value = await fetchSceneSkipPassages(props.bookId, props.fileId)
  } catch {
    failed.value = true
  }
}

onMounted(load)
</script>

<template>
  <div data-testid="scene-skip-found">
    <p v-if="failed" class="flex flex-wrap items-center gap-2 py-2 text-xs text-foreground" role="alert">
      {{ t('sceneSkip.jobs.scenes.loadFailed') }}
      <Button size="sm" variant="outline" @click="load">
        <RotateCw class="size-3.5" aria-hidden="true" />
        {{ t('common.retry') }}
      </Button>
    </p>
    <div v-else-if="!passages" class="flex flex-col gap-2 py-2" role="status" :aria-label="t('sceneSkip.jobs.scenes.loading')">
      <Skeleton class="h-3.5 w-1/2" />
      <Skeleton class="h-3.5 w-4/5" />
    </div>
    <ol v-else>
      <li v-for="(row, index) in rows" :key="index" class="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
        <div class="min-w-0 flex-1">
          <p class="flex items-baseline gap-1.5 text-[11.5px] leading-4">
            <span class="truncate font-semibold text-foreground">{{ row.chapter }}</span>
            <span class="flex-none text-muted-foreground tabular-nums">{{ row.percent }}</span>
          </p>
          <q class="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted-foreground italic" :title="row.first">{{ row.first }}</q>
        </div>
        <Tooltip v-if="row.link">
          <TooltipTrigger as-child>
            <RouterLink
              :to="row.link"
              class="inline-grid size-8 flex-none place-items-center rounded-md text-primary transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
              :aria-label="`${t('sceneSkip.card.peek')}: ${row.chapter}, ${row.percent}`"
            >
              <BookOpen class="size-4" aria-hidden="true" />
            </RouterLink>
          </TooltipTrigger>
          <TooltipContent>{{ t('sceneSkip.card.peek') }}</TooltipContent>
        </Tooltip>
      </li>
    </ol>
  </div>
</template>
