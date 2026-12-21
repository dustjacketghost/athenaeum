<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, EyeOff, Play, Search, X } from '@lucide/vue'
import { Permission, type SceneSkipListItem, type SceneSkipListSort } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatAiDollars } from '@/features/ai/lib/ai-format'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { formatDate, formatNumber } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'
import SceneSkipRuleCard from '../components/SceneSkipRuleCard.vue'
import SceneSkipScenesPanel from '../components/SceneSkipScenesPanel.vue'
import { SCENE_SKIP_PAGE_SIZE, useSceneSkipJobs } from '../composables/useSceneSkipJobs'

interface Column {
  id: string
  sort: SceneSkipListSort | null
  class: string
  end?: boolean
}

const COLUMNS: readonly Column[] = [
  { id: 'book', sort: 'title', class: 'w-[38%] ps-4 max-lg:w-full' },
  { id: 'result', sort: 'scenes', class: '' },
  { id: 'model', sort: null, class: 'max-lg:hidden' },
  { id: 'scanned', sort: 'scanned', class: 'max-sm:hidden', end: true },
  { id: 'cost', sort: 'cost', class: 'pe-4', end: true },
]

const { t } = useI18n()
const jobs = useSceneSkipJobs()
const { query, sort, direction, offset, items, total, loading, failed, searching, summary, queue, queueBusy } = jobs
const { hasPermission } = usePermissions()
const canEditMetadata = computed(() => hasPermission(Permission.LibraryEditMetadata))
const openKey = ref<string | null>(null)

const tiles = computed(() => [
  { id: 'scanned', value: summary.value ? formatNumber(summary.value.ready) : null },
  { id: 'withScenes', value: summary.value ? formatNumber(summary.value.withScenes) : null },
  { id: 'spent', value: summary.value ? formatAiDollars(summary.value.cost) : null },
  { id: 'typical', value: summary.value ? (summary.value.medianCost === null ? '' : formatAiDollars(summary.value.medianCost)) : null },
])

const pageEnd = computed(() => Math.min(total.value, offset.value + items.value.length))
const hasPrevious = computed(() => offset.value > 0)
const hasNext = computed(() => offset.value + SCENE_SKIP_PAGE_SIZE < total.value)
const showPager = computed(() => total.value > SCENE_SKIP_PAGE_SIZE)
const queueLine = computed(() => {
  const current = queue.value
  if (!current || (current.waiting === 0 && !current.paused)) return null
  if (current.paused) return t('sceneSkip.jobs.queuePaused', { count: current.waiting, reason: current.paused })
  return t('sceneSkip.jobs.queueWaiting', { count: current.waiting })
})

function columnLabel(column: Column): string {
  return t(`sceneSkip.jobs.columns.${column.id}`)
}

function ariaSort(column: Column): 'ascending' | 'descending' | 'none' | undefined {
  if (!column.sort) return undefined
  if (sort.value !== column.sort) return 'none'
  return direction.value === 'asc' ? 'ascending' : 'descending'
}

function sortIcon(column: Column) {
  if (sort.value !== column.sort) return ArrowUpDown
  return direction.value === 'asc' ? ArrowUp : ArrowDown
}

function handleSort(column: Column) {
  if (column.sort) jobs.sortBy(column.sort)
}

function resultLabel(item: SceneSkipListItem): string {
  if (item.state === 'running') return t('sceneSkip.card.running', { done: formatNumber(item.done), total: formatNumber(item.total) })
  if (item.state === 'failed') return t('sceneSkip.jobs.failed')
  return t('sceneSkip.card.scenes', { count: item.scenes })
}

function resultClass(item: SceneSkipListItem): string {
  if (item.state === 'failed') return 'text-destructive'
  if (item.state === 'ready' && item.scenes > 0) return 'text-foreground font-medium'
  return 'text-muted-foreground'
}

function canOpen(item: SceneSkipListItem): boolean {
  return canEditMetadata.value && item.state === 'ready' && item.scenes > 0 && item.bookId !== null
}

function isOpen(item: SceneSkipListItem): boolean {
  return openKey.value === item.key
}

function toggleScenes(item: SceneSkipListItem) {
  openKey.value = isOpen(item) ? null : item.key
}

function scannedLabel(item: SceneSkipListItem): string {
  return formatDate(new Date(item.finishedAt ?? item.startedAt))
}

function costLabel(item: SceneSkipListItem): string {
  return item.cost === null ? '' : formatAiDollars(item.cost)
}

function bookLink(item: SceneSkipListItem) {
  return item.bookId === null ? null : { name: 'book-detail', params: { bookId: item.bookId } }
}

function previousPage() {
  offset.value = Math.max(0, offset.value - SCENE_SKIP_PAGE_SIZE)
}

function nextPage() {
  offset.value += SCENE_SKIP_PAGE_SIZE
}

function handleClearSearch() {
  jobs.clearSearch()
}

function handleRetry() {
  void jobs.load()
}

async function handleResume() {
  try {
    await jobs.resume()
  } catch (reason) {
    toast.error(errorMessage(reason, 'sceneSkip.errors.queue'))
  }
}

async function handleClearQueue() {
  try {
    await jobs.clear()
  } catch (reason) {
    toast.error(errorMessage(reason, 'sceneSkip.errors.queue'))
  }
}
</script>

<template>
  <section class="flex max-w-5xl flex-col gap-4" aria-labelledby="scene-skip-jobs-title">
    <h2 id="scene-skip-jobs-title" class="sr-only">{{ t('sceneSkip.jobs.title') }}</h2>

    <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="scene-skip-overview">
      <div v-for="tile in tiles" :key="tile.id" class="rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
        <dt class="text-xs text-muted-foreground">{{ t(`sceneSkip.jobs.overview.${tile.id}`) }}</dt>
        <dd class="mt-1 text-xl font-semibold text-foreground tabular-nums" :data-testid="`scene-skip-${tile.id}`">
          <Skeleton v-if="tile.value === null" class="h-7 w-16" />
          <span v-else-if="tile.value === ''" class="text-sm font-normal text-muted-foreground">{{ t('sceneSkip.jobs.overview.unknown') }}</span>
          <template v-else>{{ tile.value }}</template>
        </dd>
      </div>
    </dl>

    <div
      v-if="queueLine"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-xs"
      data-testid="scene-skip-queue"
    >
      <span :class="queue?.paused ? 'text-destructive' : 'text-foreground'">{{ queueLine }}</span>
      <div class="flex gap-2">
        <Button v-if="queue?.paused" variant="outline" size="sm" :disabled="queueBusy" @click="handleResume">
          <Play class="size-3.5" aria-hidden="true" />
          {{ t('sceneSkip.jobs.resume') }}
        </Button>
        <Button
          v-if="(queue?.waiting ?? 0) > 0"
          variant="outline"
          size="sm"
          :disabled="queueBusy"
          data-testid="scene-skip-queue-clear"
          @click="handleClearQueue"
        >
          <X class="size-3.5" aria-hidden="true" />
          {{ t('sceneSkip.jobs.clearQueue') }}
        </Button>
      </div>
    </div>

    <section class="overflow-hidden rounded-xl border border-border bg-card shadow-xs" aria-labelledby="scene-skip-list-title">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 id="scene-skip-list-title" class="text-sm font-semibold text-foreground">{{ t('sceneSkip.jobs.listTitle') }}</h3>
        <div class="relative w-full sm:w-64">
          <Search class="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            v-model="query"
            type="search"
            class="h-8 ps-8 text-sm"
            :placeholder="t('sceneSkip.jobs.search')"
            :aria-label="t('sceneSkip.jobs.search')"
          />
        </div>
      </div>

      <div v-if="loading" class="divide-y divide-border" role="status" :aria-label="t('sceneSkip.jobs.loading')">
        <div v-for="index in 4" :key="index" class="px-4 py-2.5">
          <Skeleton class="h-3.5 w-2/5" />
        </div>
      </div>

      <p v-else-if="failed && items.length === 0" class="px-4 py-6 text-sm text-foreground" role="alert">
        {{ t('sceneSkip.jobs.loadFailed') }}
        <button
          type="button"
          class="ms-1 font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="handleRetry"
        >
          {{ t('common.retry') }}
        </button>
      </p>

      <div v-else-if="items.length === 0" class="flex flex-col items-center gap-3 px-6 py-12 text-center" data-testid="scene-skip-empty">
        <span class="grid size-11 place-items-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
          <component :is="searching ? Search : EyeOff" class="size-5" />
        </span>
        <p class="text-sm font-medium text-foreground">{{ searching ? t('sceneSkip.jobs.noMatch') : t('sceneSkip.jobs.empty') }}</p>
        <Button v-if="searching" variant="outline" size="sm" @click="handleClearSearch">
          <X class="size-3.5" aria-hidden="true" />
          {{ t('sceneSkip.jobs.clearSearch') }}
        </Button>
      </div>

      <table v-else class="w-full border-collapse text-start">
        <thead class="border-b border-border bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th
              v-for="column in COLUMNS"
              :key="column.id"
              scope="col"
              class="py-1 pe-3 font-medium whitespace-nowrap"
              :class="[column.class, column.end ? 'text-end' : 'text-start']"
              :aria-sort="ariaSort(column)"
            >
              <button
                v-if="column.sort"
                type="button"
                class="-mx-1.5 inline-flex items-center gap-1 rounded-sm px-1.5 py-1 text-xs font-medium transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                :class="sort === column.sort ? 'text-foreground' : 'text-muted-foreground'"
                @click="handleSort(column)"
              >
                {{ columnLabel(column) }}
                <component :is="sortIcon(column)" class="size-3" aria-hidden="true" />
              </button>
              <span v-else>{{ columnLabel(column) }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="item in items" :key="item.key">
            <tr class="border-t border-border first:border-t-0" data-testid="scene-skip-row">
              <td class="max-w-0 py-2 ps-4 pe-3 text-sm">
                <RouterLink
                  v-if="bookLink(item)"
                  :to="bookLink(item)!"
                  class="block truncate text-foreground hover:underline"
                  :title="item.title ?? ''"
                >
                  {{ item.title ?? t('sceneSkip.jobs.untitled') }}
                </RouterLink>
                <span v-else class="block truncate text-muted-foreground">{{ t('sceneSkip.jobs.noBook') }}</span>
                <span v-if="item.startedBy" class="block truncate text-xs text-muted-foreground">{{
                  t('sceneSkip.jobs.by', { name: item.startedBy })
                }}</span>
              </td>
              <td class="py-2 pe-3 text-xs whitespace-nowrap" :class="resultClass(item)" :title="item.error ?? undefined">
                <button
                  v-if="canOpen(item)"
                  type="button"
                  class="-mx-1.5 inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  :aria-expanded="isOpen(item)"
                  :aria-controls="`scene-skip-scenes-${item.key}`"
                  :title="t('sceneSkip.jobs.scenes.show')"
                  data-testid="scene-skip-toggle"
                  @click="toggleScenes(item)"
                >
                  {{ resultLabel(item) }}
                  <ChevronDown class="size-3 transition-transform" :class="isOpen(item) ? 'rotate-180' : ''" aria-hidden="true" />
                </button>
                <template v-else>{{ resultLabel(item) }}</template>
              </td>
              <td class="max-w-0 py-2 pe-3 text-xs text-muted-foreground max-lg:hidden">
                <span class="block truncate" :title="item.model ?? ''">{{ item.model }}</span>
              </td>
              <td class="py-2 pe-3 text-end text-xs whitespace-nowrap text-muted-foreground tabular-nums max-sm:hidden">{{ scannedLabel(item) }}</td>
              <td class="py-2 pe-4 text-end text-xs whitespace-nowrap text-foreground tabular-nums">{{ costLabel(item) }}</td>
            </tr>
            <tr v-if="isOpen(item) && canOpen(item) && item.bookId !== null" :id="`scene-skip-scenes-${item.key}`" class="bg-muted/20">
              <td :colspan="COLUMNS.length" class="p-0">
                <SceneSkipScenesPanel
                  :key="`${item.bookId}-${item.fileId}`"
                  :book-id="item.bookId"
                  :file-id="item.fileId"
                  :can-edit="canEditMetadata"
                />
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </section>

    <nav v-if="showPager" class="flex items-center justify-between gap-3 text-sm" :aria-label="t('aiArea.activity.pager.label')">
      <span class="text-muted-foreground tabular-nums">
        {{ t('aiArea.activity.pager.range', { from: formatNumber(offset + 1), to: formatNumber(pageEnd), total: formatNumber(total) }) }}
      </span>
      <div class="flex gap-1">
        <Button
          variant="outline"
          size="icon"
          class="size-8"
          :disabled="!hasPrevious"
          :aria-label="t('aiArea.activity.pager.previous')"
          @click="previousPage"
        >
          <ChevronLeft class="size-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
        <Button variant="outline" size="icon" class="size-8" :disabled="!hasNext" :aria-label="t('aiArea.activity.pager.next')" @click="nextPage">
          <ChevronRight class="size-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </div>
    </nav>

    <SceneSkipRuleCard />
  </section>
</template>
