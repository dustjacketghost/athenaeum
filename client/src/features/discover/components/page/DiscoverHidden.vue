<script setup lang="ts">
import { onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { RouterLink } from 'vue-router'
import { LoaderCircle } from '@lucide/vue'
import type { DiscoverHiddenBook, DiscoveryExcludedSeed, DiscoveryMute } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import RequestCover from '@/features/book-requests/components/RequestCover.vue'
import { getHiddenBooks, restoreAllHiddenBooks, restoreHiddenBook } from '@/features/discover-hub/api/discover-hub'
import SeriesName from '@/features/discover-hub/components/SeriesName.vue'
import { useHubList } from '@/features/discover-hub/composables/useHubList'
import { formatList } from '@/i18n/formatters'
import { api } from '@/lib/api'
import { useDiscoveryAccess } from '../../composables/useDiscovery'
import { useDiscoveryMarks } from '../../composables/useDiscoveryMarks'

const { t } = useI18n()
/** Fork: one list for what was hidden under For you and under Coming soon. */
const { books: works, loading, failed, loaded, hasMore, load, drop } = useHubList(getHiddenBooks)
const { unmute, allowSeed, noteHidden, forgetHidden } = useDiscoveryMarks()
/** Names and set-aside books only steer For you. */
const suggests = useDiscoveryAccess('page', false)
const mutes = shallowRef<DiscoveryMute[]>([])
const seeds = shallowRef<DiscoveryExcludedSeed[]>([])
const confirming = ref(false)
const clearing = ref(false)
const ROW = 'flex min-h-14 items-center gap-3 px-3 py-1.5'

async function read<T>(path: string): Promise<T | null> {
  try {
    const response = await api('/api/v1/discover/' + path)
    return response.ok ? ((await response.json()) as T) : null
  } catch {
    return null
  }
}

onMounted(() => void load())
async function loadChoices() {
  const [mutedNames, setAside] = await Promise.all([read<DiscoveryMute[]>('mutes'), read<DiscoveryExcludedSeed[]>('seed-exclusions')])
  mutes.value = mutedNames ?? []
  seeds.value = setAside ?? []
}
watch(suggests, (on) => on && void loadChoices(), { immediate: true })

function failedToast() {
  toast.error(t('discover.undoFailed'))
}
async function restore(work: DiscoverHiddenBook) {
  try {
    await restoreHiddenBook(work.key)
    noteHidden(work.workKey, false)
    // Hidden on both shelves, a book has two rows, and one Restore brings back both.
    for (const entry of works.value.filter(({ workKey }) => workKey === work.workKey)) drop(entry)
  } catch {
    failedToast()
  }
}
async function showAgain(mute: DiscoveryMute) {
  if (await unmute(mute.kind, mute.name)) mutes.value = mutes.value.filter((entry) => entry !== mute)
  else failedToast()
}
async function useAgain(seed: DiscoveryExcludedSeed) {
  if (await allowSeed(seed.bookId)) seeds.value = seeds.value.filter((entry) => entry.bookId !== seed.bookId)
  else failedToast()
}
function askRestoreAll() {
  confirming.value = true
}
function cancelRestoreAll() {
  confirming.value = false
}
async function restoreAll() {
  clearing.value = true
  try {
    await restoreAllHiddenBooks()
    forgetHidden()
    await load()
  } catch {
    failedToast()
  } finally {
    clearing.value = false
    confirming.value = false
  }
}
function loadMore() {
  void load(true)
}
function retry() {
  void load()
}
</script>

<template>
  <div class="space-y-8">
    <section class="space-y-3" aria-labelledby="discover-hidden-books">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="discover-hidden-books" class="text-base font-semibold">{{ t('discover.page.hiddenBooks') }}</h2>
        <Button v-if="works.length" variant="outline" size="sm" @click="askRestoreAll">{{ t('discover.page.restoreAll') }}</Button>
      </div>
      <p v-if="loading && !loaded" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{ t('discover.page.loadingList') }}
      </p>
      <div v-else-if="failed && !works.length" role="status" class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        {{ t('discover.page.listFailed') }}<Button variant="outline" size="sm" @click="retry">{{ t('common.retry') }}</Button>
      </div>
      <p v-else-if="loaded && !works.length" class="text-sm text-muted-foreground">{{ t('discover.page.hiddenEmpty') }}</p>
      <ul v-if="works.length" class="divide-y divide-border rounded-xl border border-border bg-card/40">
        <li v-for="work in works" :key="work.key" :class="ROW" data-testid="discover-hidden-row">
          <RequestCover
            :src="work.coverUrl"
            :media-kind="work.coverShape === 'portrait' ? 'ebook' : 'audiobook'"
            class="shrink-0 rounded-sm"
            :class="work.coverShape === 'portrait' ? 'aspect-[2/3] w-7' : 'aspect-square w-9'"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-foreground" :title="work.title">{{ work.title }}</p>
            <SeriesName v-if="work.seriesName" :name="work.seriesName" :index="work.seriesIndex" class="text-xs text-muted-foreground" />
            <p class="truncate text-xs text-muted-foreground">
              {{ formatList(work.authors) }} · {{ work.reason === 'read' ? t('discover.page.readElsewhere') : t('discover.page.notInterested') }}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            class="shrink-0 text-foreground hover:text-primary"
            :aria-label="t('discover.page.restoreBook', { title: work.title })"
            @click="restore(work)"
          >
            {{ t('discover.page.restore') }}
          </Button>
        </li>
      </ul>
      <div v-if="hasMore && loaded" class="flex justify-center">
        <Button variant="outline" size="sm" :disabled="loading" @click="loadMore">{{ t('discover.page.loadMore') }}</Button>
      </div>
    </section>

    <section v-if="suggests" class="space-y-3" aria-labelledby="discover-hidden-names">
      <h2 id="discover-hidden-names" class="text-base font-semibold">{{ t('discover.page.hiddenNames') }}</h2>
      <p v-if="!mutes.length" class="text-sm text-muted-foreground">{{ t('discover.page.hiddenNamesEmpty') }}</p>
      <ul v-else class="divide-y divide-border rounded-xl border border-border bg-card/40">
        <li v-for="mute in mutes" :key="mute.kind + mute.name" :class="ROW">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-foreground" :title="mute.name">{{ mute.name }}</p>
            <p class="text-xs text-muted-foreground">{{ mute.kind === 'author' ? t('discover.page.kindAuthor') : t('discover.page.kindSeries') }}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            class="shrink-0 text-foreground hover:text-primary"
            :aria-label="t('discover.page.restoreName', { name: mute.name })"
            @click="showAgain(mute)"
          >
            {{ t('discover.page.restore') }}
          </Button>
        </li>
      </ul>
    </section>

    <section v-if="suggests" class="space-y-3" aria-labelledby="discover-set-aside">
      <h2 id="discover-set-aside" class="text-base font-semibold">{{ t('discover.page.setAside') }}</h2>
      <p class="text-sm text-muted-foreground">{{ seeds.length ? t('discover.page.setAsideHint') : t('discover.page.setAsideEmpty') }}</p>
      <ul v-if="seeds.length" class="divide-y divide-border rounded-xl border border-border bg-card/40">
        <li v-for="seed in seeds" :key="seed.bookId" :class="ROW">
          <div class="min-w-0 flex-1">
            <RouterLink
              :to="{ name: 'book-detail', params: { id: seed.bookId } }"
              class="block truncate text-sm font-medium text-foreground hover:text-primary"
              >{{ seed.title }}</RouterLink
            >
            <p v-if="seed.author" class="truncate text-xs text-muted-foreground">{{ seed.author }}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            class="shrink-0 text-foreground hover:text-primary"
            :aria-label="t('discover.page.useAgainLabel', { title: seed.title })"
            @click="useAgain(seed)"
          >
            {{ t('discover.page.useAgain') }}
          </Button>
        </li>
      </ul>
    </section>

    <ConfirmDialog
      :open="confirming"
      :busy="clearing"
      :destructive="false"
      :title="t('discover.page.restoreAllTitle')"
      :description="t('discover.page.restoreAllBody')"
      :confirm-label="t('discover.page.restoreAll')"
      @confirm="restoreAll"
      @cancel="cancelRestoreAll"
    />
  </div>
</template>
