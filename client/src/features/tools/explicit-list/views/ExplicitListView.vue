<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { EyeOff, FileUp, Loader2, X } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'
import { useExplicitList } from '../composables/useExplicitList'
import type { ExplicitListGroup } from '../utils/explicit-list'

/** Only this many titles are listed before the rest are counted, so long lists stay quick. */
const PREVIEW_LIMIT = 100

const { t } = useI18n()
const list = useExplicitList()
const fileInput = ref<HTMLInputElement | null>(null)

const preview = computed(() => list.toMark.value.slice(0, PREVIEW_LIMIT))
const moreCount = computed(() => Math.max(0, list.toMark.value.length - PREVIEW_LIMIT))

function groupLabel(group: ExplicitListGroup): string {
  const category = group.category || t('tools.explicitList.noCategory')
  return group.confidence ? t('tools.explicitList.groupLabel', { category, confidence: group.confidence }) : category
}

function openFilePicker() {
  fileInput.value?.click()
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await list.loadFile(file)
}

function handlePaste(event: Event) {
  list.setPasted((event.target as HTMLTextAreaElement).value)
}

function handleClearFile() {
  list.clearFile()
}

function handleCheck() {
  void list.check()
}

function handleMark() {
  void list.mark()
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto max-w-3xl space-y-4">
      <header class="space-y-1">
        <h1 class="text-base font-semibold text-foreground">{{ t('tools.explicitList.title') }}</h1>
        <p class="text-sm text-muted-foreground">{{ t('tools.explicitList.description') }}</p>
      </header>

      <section class="space-y-3 rounded-lg border border-border/70 bg-card/50 p-4" data-testid="explicit-list-source">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="min-w-0 space-y-1">
            <h2 class="text-sm font-semibold text-foreground">{{ t('tools.explicitList.fileTitle') }}</h2>
            <p class="text-sm text-muted-foreground">{{ t('tools.explicitList.fileHint') }}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            class="shrink-0"
            :disabled="list.busy.value"
            data-testid="explicit-list-choose-file"
            @click="openFilePicker"
          >
            <FileUp aria-hidden="true" />
            {{ t('tools.explicitList.chooseFile') }}
          </Button>
          <input ref="fileInput" type="file" accept=".csv,text/csv" class="sr-only" data-testid="explicit-list-file" @change="handleFileChange" />
        </div>

        <div v-if="list.fileName.value" class="flex items-center gap-2 text-sm text-foreground" data-testid="explicit-list-file-name">
          <span class="min-w-0 truncate">{{ list.fileName.value }}</span>
          <button
            type="button"
            class="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground"
            :aria-label="t('tools.explicitList.clearFile')"
            :disabled="list.busy.value"
            @click="handleClearFile"
          >
            <X :size="14" aria-hidden="true" />
          </button>
        </div>

        <fieldset v-if="list.groups.value.length > 0" class="space-y-2" data-testid="explicit-list-groups">
          <legend class="text-xs text-muted-foreground">{{ t('tools.explicitList.groupsHint') }}</legend>
          <label v-for="group in list.groups.value" :key="group.key" class="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              class="rounded-xs accent-primary"
              :checked="list.selectedGroups.value.has(group.key)"
              :disabled="list.busy.value"
              @change="list.toggleGroup(group.key)"
            />
            <span class="min-w-0 flex-1 truncate">{{ groupLabel(group) }}</span>
            <span class="shrink-0 tabular-nums text-muted-foreground">{{ formatNumber(group.bookIds.length) }}</span>
          </label>
        </fieldset>

        <div v-if="!list.fileName.value" class="space-y-1.5">
          <label for="explicit-list-ids" class="text-xs text-muted-foreground">{{ t('tools.explicitList.pasteLabel') }}</label>
          <textarea
            id="explicit-list-ids"
            rows="3"
            class="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            :placeholder="t('tools.explicitList.pastePlaceholder')"
            :value="list.pasted.value"
            :disabled="list.busy.value"
            data-testid="explicit-list-paste"
            @input="handlePaste"
          ></textarea>
        </div>

        <p v-if="list.error.value" class="text-sm text-destructive" role="alert" data-testid="explicit-list-error">{{ list.error.value }}</p>

        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-sm text-muted-foreground" data-testid="explicit-list-chosen">
            {{ t('tools.explicitList.chosen', { count: list.chosenIds.value.length }) }}
          </p>
          <Button
            variant="outline"
            size="sm"
            class="shrink-0"
            :disabled="list.busy.value || list.chosenIds.value.length === 0"
            data-testid="explicit-list-check"
            @click="handleCheck"
          >
            <Loader2 v-if="list.step.value === 'checking'" class="animate-spin" aria-hidden="true" />
            {{ t('tools.explicitList.check') }}
          </Button>
        </div>
      </section>

      <div v-if="list.busy.value" class="space-y-1.5" role="status" aria-live="polite">
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div class="h-full rounded-full bg-primary transition-[width] duration-300" :style="{ width: `${list.progressPercent.value}%` }" />
        </div>
        <p class="text-xs text-muted-foreground">
          {{
            t(list.step.value === 'checking' ? 'tools.explicitList.checking' : 'tools.explicitList.marking', {
              processed: formatNumber(list.processed.value),
              total: formatNumber(list.total.value),
            })
          }}
        </p>
      </div>

      <section
        v-if="list.step.value === 'review' || list.step.value === 'marking' || list.step.value === 'done'"
        class="space-y-3 rounded-lg border border-border/70 bg-card/50 p-4"
        data-testid="explicit-list-review"
      >
        <ul class="space-y-0.5 text-sm text-foreground">
          <li data-testid="explicit-list-to-mark">{{ t('tools.explicitList.toMark', { count: list.toMark.value.length }) }}</li>
          <li class="text-muted-foreground">{{ t('tools.explicitList.alreadyExplicit', { count: list.alreadyExplicit.value }) }}</li>
          <li v-if="list.missing.value > 0" class="text-muted-foreground" data-testid="explicit-list-missing">
            {{ t('tools.explicitList.missing', { count: list.missing.value }) }}
          </li>
        </ul>

        <p v-if="list.step.value === 'done'" class="text-sm font-medium text-foreground" role="status" data-testid="explicit-list-done">
          {{ t('tools.explicitList.done', { count: list.changed.value }) }}
        </p>

        <template v-else-if="list.toMark.value.length > 0">
          <ul class="max-h-72 space-y-1 overflow-y-auto rounded-md border border-border/60 p-2 text-sm" data-testid="explicit-list-preview">
            <li v-for="book in preview" :key="book.bookId" class="flex items-baseline gap-2">
              <router-link :to="`/book/${book.bookId}`" class="min-w-0 truncate text-foreground hover:underline">
                {{ book.title || t('tools.explicitList.untitled', { id: book.bookId }) }}
              </router-link>
            </li>
            <li v-if="moreCount > 0" class="text-muted-foreground">{{ t('tools.explicitList.more', { count: moreCount }) }}</li>
          </ul>
          <div class="flex justify-end">
            <Button size="sm" :disabled="list.busy.value" data-testid="explicit-list-mark" @click="handleMark">
              <Loader2 v-if="list.step.value === 'marking'" class="animate-spin" aria-hidden="true" />
              <EyeOff v-else aria-hidden="true" />
              {{ t('tools.explicitList.mark', { count: list.toMark.value.length }) }}
            </Button>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
