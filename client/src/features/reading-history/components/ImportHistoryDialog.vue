<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AudioLines, BookMarked, Check, FileUp, Loader2, Upload, X } from '@lucide/vue'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { toast } from 'vue-sonner'
import { Permission, STORYGRAPH_IMPORT_MAX_CSV_BYTES, type ReadHistoryImportRow, type ReadHistoryImportSource } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { SECRET_INPUT_ATTRS } from '@/lib/secret-input'
import { formatNumber } from '@/i18n/formatters'
import { isSelectable, useReadHistoryImport } from '../composables/useReadHistoryImport'
import { useCurrentRatingScale } from '@/features/book/lib/rating-scale'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ imported: [] }>()

const { t } = useI18n()
const { hasPermission } = usePermissions()
const importer = useReadHistoryImport()
const { format: formatRating } = useCurrentRatingScale()
const { loading, selectedCount } = importer

const ROW_PAGE = 100

const canStorygraph = computed(() => hasPermission(Permission.StorygraphSync))
const canAudiobookshelf = computed(() => hasPermission(Permission.ManageAppSettings))
const source = ref<ReadHistoryImportSource>('storygraph')
const csv = ref<string | null>(null)
const fileName = ref<string | null>(null)
const fileError = ref<string | null>(null)
const serverUrl = ref('')
const apiKey = ref('')
const shownRows = ref(ROW_PAGE)
const showUnmatched = ref(false)

const preview = computed(() => importer.preview.value)
const result = computed(() => importer.result.value)
const rows = computed(() => {
  const selectable = importer.selectableRows.value
  return [...selectable.filter((row) => row.outcome === 'needs_review'), ...selectable.filter((row) => row.outcome === 'will_update')]
})
const visibleRows = computed(() => rows.value.slice(0, shownRows.value))
const unmatchedRows = computed(() => preview.value?.rows.filter((row) => row.outcome === 'unmatched') ?? [])
const visibleUnmatched = computed(() => unmatchedRows.value.slice(0, ROW_PAGE))
const canCheck = computed(() =>
  source.value === 'storygraph' ? csv.value !== null : serverUrl.value.trim().length > 0 && apiKey.value.trim().length > 0,
)
const errorText = computed(() => {
  const error = importer.error.value
  if (error === null) return null
  return error || t('readHistoryImport.errors.generic')
})

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    importer.reset()
    csv.value = null
    fileName.value = null
    fileError.value = null
    apiKey.value = ''
    shownRows.value = ROW_PAGE
    showUnmatched.value = false
    source.value = canStorygraph.value ? 'storygraph' : 'audiobookshelf'
  },
  { immediate: true },
)

function handleSourceStorygraph() {
  source.value = 'storygraph'
}

function handleSourceAudiobookshelf() {
  source.value = 'audiobookshelf'
}

async function handleFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  csv.value = null
  fileError.value = null
  fileName.value = file?.name ?? null
  if (!file) return
  if (file.size > STORYGRAPH_IMPORT_MAX_CSV_BYTES) {
    fileError.value = t('readHistoryImport.storygraph.tooLarge')
    return
  }
  csv.value = await file.text()
}

async function handleCheck() {
  if (!canCheck.value) return
  shownRows.value = ROW_PAGE
  if (source.value === 'storygraph') await importer.loadPreview({ source: 'storygraph', csv: csv.value! })
  else await importer.loadPreview({ source: 'audiobookshelf', serverUrl: serverUrl.value.trim(), apiKey: apiKey.value.trim() })
}

function handleBack() {
  importer.reset()
}

function handleToggle(row: ReadHistoryImportRow) {
  importer.toggle(row.key)
}

function handleShowMore() {
  shownRows.value += ROW_PAGE
}

function handleToggleUnmatched() {
  showUnmatched.value = !showUnmatched.value
}

async function handleApply() {
  const applied = await importer.apply()
  if (!applied) return
  emit('imported')
  if (applied.failed > 0) toast.warning(t('readHistoryImport.result.someFailed', { count: applied.failed }))
  else toast.success(t('readHistoryImport.result.toast', { count: applied.applied }))
}

function rowDetail(row: ReadHistoryImportRow): string {
  const parts = [row.sourceStatusLabel]
  if (row.finishedOn) parts.push(t('readHistoryImport.row.finished', { date: row.finishedOn }))
  else if (row.startedOn) parts.push(t('readHistoryImport.row.started', { date: row.startedOn }))
  if (row.progressPercent !== null && row.importedStatus !== 'read') parts.push(`${formatNumber(row.progressPercent)}%`)
  if (row.rating !== null) parts.push(t('readHistoryImport.row.rating', { rating: formatRating(row.rating) }))
  return parts.join(' · ')
}

function rowAuthors(authors: string[]): string {
  return authors.join(', ')
}

function isChecked(row: ReadHistoryImportRow): boolean {
  return isSelectable(row) && importer.selected.value.has(row.key)
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-scrim" />
      <DialogContent
        aria-modal="true"
        class="fixed inset-x-0 bottom-0 z-[70] flex max-h-[92svh] flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-xl focus-visible:outline-none md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:max-h-[calc(100svh-3rem)] md:w-[min(calc(100%-2rem),760px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg"
      >
        <header class="flex items-start gap-4 border-b border-border px-4 py-4 md:px-6 md:py-5">
          <span class="hidden size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary md:flex"
            ><Upload class="size-[18px]" aria-hidden="true"
          /></span>
          <div class="min-w-0">
            <DialogTitle class="text-lg font-semibold text-foreground">{{ t('readHistoryImport.title') }}</DialogTitle>
            <DialogDescription class="mt-1 text-sm text-muted-foreground">{{ t('readHistoryImport.description') }}</DialogDescription>
          </div>
          <DialogClose
            class="-me-2 -mt-1 ms-auto grid size-8 shrink-0 place-items-center rounded-md text-foreground hover:bg-muted"
            :aria-label="t('common.close')"
          >
            <X class="size-4" aria-hidden="true" />
          </DialogClose>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
          <p v-if="errorText" class="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground" role="alert">
            {{ errorText }}
          </p>

          <div v-if="result" class="flex flex-col gap-2 text-sm text-foreground" data-testid="import-result">
            <p class="flex items-center gap-2 font-semibold">
              <Check class="size-4 text-primary" aria-hidden="true" />{{ t('readHistoryImport.result.title', { count: result.applied }) }}
            </p>
            <ul class="list-disc ps-6 text-muted-foreground">
              <li>{{ t('readHistoryImport.result.statuses', { count: result.statusesApplied }) }}</li>
              <li>{{ t('readHistoryImport.result.progress', { count: result.progressApplied }) }}</li>
              <li>{{ t('readHistoryImport.result.ratings', { count: result.ratingsApplied }) }}</li>
              <li v-if="result.failed > 0">{{ t('readHistoryImport.result.failed', { count: result.failed }) }}</li>
            </ul>
          </div>

          <div v-else-if="preview" class="flex flex-col gap-4">
            <dl class="grid grid-cols-2 gap-2 text-center sm:grid-cols-4" data-testid="import-summary">
              <div class="rounded-lg border border-border px-2 py-2">
                <dt class="text-[11px] text-muted-foreground">{{ t('readHistoryImport.summary.willUpdate') }}</dt>
                <dd class="text-lg font-semibold text-foreground">{{ formatNumber(preview.summary.willUpdate) }}</dd>
              </div>
              <div class="rounded-lg border border-border px-2 py-2">
                <dt class="text-[11px] text-muted-foreground">{{ t('readHistoryImport.summary.needsReview') }}</dt>
                <dd class="text-lg font-semibold text-foreground">{{ formatNumber(preview.summary.needsReview) }}</dd>
              </div>
              <div class="rounded-lg border border-border px-2 py-2">
                <dt class="text-[11px] text-muted-foreground">{{ t('readHistoryImport.summary.upToDate') }}</dt>
                <dd class="text-lg font-semibold text-foreground">{{ formatNumber(preview.summary.upToDate) }}</dd>
              </div>
              <div class="rounded-lg border border-border px-2 py-2">
                <dt class="text-[11px] text-muted-foreground">{{ t('readHistoryImport.summary.unmatched') }}</dt>
                <dd class="text-lg font-semibold text-foreground">{{ formatNumber(preview.summary.unmatched) }}</dd>
              </div>
            </dl>

            <p v-if="rows.length === 0" class="text-sm text-muted-foreground">{{ t('readHistoryImport.preview.nothing') }}</p>
            <template v-else>
              <p class="text-xs text-muted-foreground">{{ t('readHistoryImport.preview.hint') }}</p>
              <ul class="flex flex-col divide-y divide-border rounded-lg border border-border">
                <li v-for="row in visibleRows" :key="row.key">
                  <label class="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      class="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                      :checked="isChecked(row)"
                      :data-key="row.key"
                      @change="handleToggle(row)"
                    />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-medium text-foreground">{{ row.localTitle ?? row.sourceTitle }}</span>
                      <span class="block truncate text-xs text-muted-foreground">{{ rowAuthors(row.localAuthors) }}</span>
                      <span class="block text-xs text-foreground">{{ rowDetail(row) }}</span>
                      <span class="block text-xs" :class="row.outcome === 'needs_review' ? 'text-primary' : 'text-muted-foreground'">
                        <template v-if="row.outcome === 'needs_review'"
                          >{{ t('readHistoryImport.row.matchedAs', { title: row.sourceTitle ?? '' }) }} </template>{{ row.reason }}
                      </span>
                    </span>
                  </label>
                </li>
              </ul>
              <Button v-if="rows.length > visibleRows.length" variant="ghost" class="self-start" @click="handleShowMore">
                {{ t('readHistoryImport.preview.showMore', { count: rows.length - visibleRows.length }) }}
              </Button>
            </template>

            <div v-if="unmatchedRows.length > 0">
              <Button variant="ghost" class="px-0" @click="handleToggleUnmatched">
                {{
                  t(showUnmatched ? 'readHistoryImport.preview.hideUnmatched' : 'readHistoryImport.preview.showUnmatched', {
                    count: unmatchedRows.length,
                  })
                }}
              </Button>
              <ul v-if="showUnmatched" class="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                <li v-for="row in visibleUnmatched" :key="row.key" class="truncate">{{ row.sourceTitle }} - {{ rowAuthors(row.sourceAuthors) }}</li>
                <li v-if="unmatchedRows.length > visibleUnmatched.length">
                  {{ t('readHistoryImport.preview.andMore', { count: unmatchedRows.length - visibleUnmatched.length }) }}
                </li>
              </ul>
            </div>
          </div>

          <div v-else class="flex flex-col gap-4">
            <div v-if="canStorygraph && canAudiobookshelf" class="grid grid-cols-2 gap-2" role="group" :aria-label="t('readHistoryImport.source')">
              <button
                type="button"
                class="flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm font-semibold transition-colors"
                :class="
                  source === 'storygraph' ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border text-foreground hover:bg-muted/60'
                "
                :aria-pressed="source === 'storygraph'"
                @click="handleSourceStorygraph"
              >
                <BookMarked class="size-4" aria-hidden="true" />{{ t('readHistoryImport.storygraph.name') }}
              </button>
              <button
                type="button"
                class="flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm font-semibold transition-colors"
                :class="
                  source === 'audiobookshelf' ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border text-foreground hover:bg-muted/60'
                "
                :aria-pressed="source === 'audiobookshelf'"
                @click="handleSourceAudiobookshelf"
              >
                <AudioLines class="size-4" aria-hidden="true" />{{ t('readHistoryImport.audiobookshelf.name') }}
              </button>
            </div>

            <div v-if="source === 'storygraph'" class="flex flex-col gap-3 text-sm">
              <p class="text-foreground">{{ t('readHistoryImport.storygraph.steps') }}</p>
              <p class="text-xs text-muted-foreground">{{ t('readHistoryImport.storygraph.carries') }}</p>
              <label class="flex cursor-pointer items-center gap-2 self-start rounded-md border border-border px-3 py-2 hover:bg-muted/60">
                <FileUp class="size-4" aria-hidden="true" />
                <span>{{ fileName ?? t('readHistoryImport.storygraph.choose') }}</span>
                <input type="file" accept=".csv,text/csv" class="sr-only" data-testid="storygraph-file" @change="handleFile" />
              </label>
              <p v-if="fileError" class="text-xs text-destructive" role="alert">{{ fileError }}</p>
            </div>

            <div v-else class="flex flex-col gap-3 text-sm">
              <p class="text-foreground">{{ t('readHistoryImport.audiobookshelf.steps') }}</p>
              <p class="text-xs text-muted-foreground">{{ t('readHistoryImport.audiobookshelf.carries') }}</p>
              <label class="flex flex-col gap-1">
                <span class="text-xs font-semibold text-foreground">{{ t('readHistoryImport.audiobookshelf.serverUrl') }}</span>
                <Input
                  v-model="serverUrl"
                  type="url"
                  inputmode="url"
                  autocomplete="url"
                  placeholder="http://192.168.1.10:13378"
                  data-testid="abs-url"
                />
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-xs font-semibold text-foreground">{{ t('readHistoryImport.audiobookshelf.apiKey') }}</span>
                <Input v-model="apiKey" v-bind="SECRET_INPUT_ATTRS" type="text" class="input-secret" data-testid="abs-key" />
              </label>
            </div>
          </div>
        </div>

        <footer class="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 md:px-6">
          <span class="flex-1" aria-hidden="true" />
          <template v-if="result">
            <DialogClose as-child>
              <Button class="max-md:flex-1">{{ t('common.close') }}</Button>
            </DialogClose>
          </template>
          <template v-else-if="preview">
            <Button variant="ghost" class="max-md:flex-1" :disabled="loading" @click="handleBack">{{ t('common.back') }}</Button>
            <Button class="max-md:flex-1" :disabled="loading || selectedCount === 0" data-testid="import-apply" @click="handleApply">
              <Loader2 v-if="loading" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ t('readHistoryImport.preview.apply', { count: selectedCount }) }}
            </Button>
          </template>
          <template v-else>
            <DialogClose as-child>
              <Button variant="ghost" class="max-md:flex-1">{{ t('common.cancel') }}</Button>
            </DialogClose>
            <Button class="max-md:flex-1" :disabled="loading || !canCheck" data-testid="import-check" @click="handleCheck">
              <Loader2 v-if="loading" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ t('readHistoryImport.check') }}
            </Button>
          </template>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
