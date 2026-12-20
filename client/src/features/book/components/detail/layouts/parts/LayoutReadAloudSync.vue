<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronDown } from '@lucide/vue'
import ReadAloudSyncMeter from '@/features/book/components/detail/details/ReadAloudSyncMeter.vue'
import ReadAloudSparkles from '@/features/read-aloud/components/ReadAloudSparkles.vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useBookDetailsLayout } from '../context'

/** Fork. The read-aloud sync chip and its popover, as on the original Details page. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { retryReadAloudSync, handleCreateReadAloud, handleToggleReadAloudSync } = ctx
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test="read-aloud-sync-trigger"
        class="inline-flex h-6 items-center overflow-hidden rounded-md border border-border text-[11px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="ctx.readAloudSyncChipAria"
        :title="ctx.readAloudSyncChipAria"
      >
        <span class="flex size-6 items-center justify-center">
          <ReadAloudSyncMeter :aligned="ctx.readAloudSyncAligned" :muted="ctx.readAloudSyncMuted" />
        </span>
        <span class="flex h-full items-center gap-1.5 border-l border-border/60 bg-background/50 pl-1.5 pr-1">
          {{ ctx.readAloudSyncChipLabel }}
          <span v-if="ctx.readAloudSyncNeedsAttention" class="size-1.5 shrink-0 rounded-full bg-warning" />
          <ChevronDown class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </span>
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-80 max-w-[calc(100vw-2rem)] p-3">
      <div v-if="ctx.readAloudSyncLoadState">
        <p class="text-xs font-semibold text-foreground">{{ t('book.detail.details.readAloudSync.title') }}</p>
        <p class="mt-1 text-xs text-muted-foreground" role="status">{{ ctx.readAloudSyncLoadMessage }}</p>
        <button
          v-if="ctx.readAloudSyncLoadState === 'failed'"
          type="button"
          class="mt-3 rounded-md border border-input px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="retryReadAloudSync"
        >
          {{ t('common.retry') }}
        </button>
      </div>
      <div v-else>
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p class="text-xs font-semibold text-foreground">{{ t('book.detail.details.readAloudSync.title') }}</p>
          <span class="text-[11px] text-muted-foreground">{{ ctx.readAloudSyncStatus }}</span>
        </div>
        <p class="mt-1 text-xs text-muted-foreground">
          {{ ctx.offersReadAloudInSync ? t('book.detail.details.readAloudSync.noneYet') : ctx.readAloudSyncDescription }}
        </p>
        <p v-if="ctx.readAloudSyncAudiobookNote" class="mt-1 text-xs text-muted-foreground">{{ ctx.readAloudSyncAudiobookNote }}</p>
        <p v-if="ctx.readAloudSyncError" class="mt-1 text-xs text-destructive" role="status" aria-live="polite">{{ ctx.readAloudSyncError }}</p>
        <div class="mt-3 flex justify-end">
          <button
            v-if="ctx.offersReadAloudInSync"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md border border-primary/60 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="handleCreateReadAloud"
          >
            <ReadAloudSparkles class="size-3.5 text-primary" />
            {{ t('book.detail.files.readAloud.action') }}
          </button>
          <button
            v-else
            type="button"
            class="rounded-md border border-input px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="ctx.readAloudSyncSaving"
            @click="handleToggleReadAloudSync"
          >
            {{ ctx.readAloudSyncToggleLabel }}
          </button>
        </div>
      </div>
    </PopoverContent>
  </Popover>
</template>
