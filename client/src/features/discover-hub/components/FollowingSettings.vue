<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Library, LoaderCircle, Search, UserRound, X } from '@lucide/vue'
import type { ReleaseFollow, ReleaseFollowKind } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useNewReleases, useReleaseFollowList } from '@/features/new-releases/composables/useNewReleases'
import { formatNumber } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'

/** Fork: every author and series a reader follows for Coming soon. */
const { t } = useI18n()
const { overview, load, followAll } = useNewReleases()
const { items, total, kind, search, loading, failed, hasMore, load: loadFollows, remove, setAutoRequest } = useReleaseFollowList()

const followingAll = ref<ReleaseFollowKind | null>(null)
const refollowAsk = ref<{ kind: ReleaseFollowKind; count: number; names: string[] } | null>(null)
const refollowing = ref(false)
const savingAutoRequest = ref<number | null>(null)

const summary = computed(() =>
  overview.value
    ? t('discoverHub.followSummary', {
        authors: formatNumber(overview.value.followCounts.author),
        series: formatNumber(overview.value.followCounts.series),
      })
    : '',
)
/** The setting that requests every followed series leaves nothing for one series' switch to change. */
const allSeriesRequested = computed(() => ['request', 'series'].includes(overview.value?.effectiveDelivery ?? ''))
const refollowDescription = computed(() => {
  const ask = refollowAsk.value
  if (!ask) return ''
  const more = ask.count - ask.names.length
  const names = more > 0 ? t('newReleases.followAll.refollow.namesMore', { names: ask.names.join(', '), count: more }) : ask.names.join(', ')
  return t(`newReleases.followAll.refollow.${ask.kind}Description`, { count: ask.count, names })
})

onMounted(() => {
  void load()
  void loadFollows()
})
watch(kind, () => void loadFollows())

let searchTimer: ReturnType<typeof setTimeout> | undefined
onScopeDispose(() => clearTimeout(searchTimer))
function handleSearch(event: Event) {
  search.value = (event.target as HTMLInputElement).value
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void loadFollows(), 250)
}
function handleKind(event: Event) {
  kind.value = (event.target as HTMLSelectElement).value as ReleaseFollowKind | 'all'
}
function loadMore() {
  void loadFollows(true)
}

async function followEvery(which: ReleaseFollowKind) {
  if (followingAll.value) return
  followingAll.value = which
  try {
    const result = await followAll(which)
    toast.success(t(`newReleases.followAll.${which}Done`, { count: result.added }))
    await loadFollows()
    // Names unfollowed on purpose are not followed again without asking.
    if (result.skipped > 0) refollowAsk.value = { kind: which, count: result.skipped, names: result.skippedNames }
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.followAll'))
  } finally {
    followingAll.value = null
  }
}
function followAuthors() {
  void followEvery('author')
}
function followSeries() {
  void followEvery('series')
}
async function confirmRefollow() {
  const ask = refollowAsk.value
  if (!ask || refollowing.value) return
  refollowing.value = true
  try {
    await followAll(ask.kind, true)
    toast.success(t('newReleases.followAll.refollow.done', { count: ask.count }))
    refollowAsk.value = null
    await loadFollows()
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.followAll'))
  } finally {
    refollowing.value = false
  }
}
function cancelRefollow() {
  refollowAsk.value = null
}

async function toggleAutoRequest(follow: ReleaseFollow, autoRequest: boolean) {
  if (savingAutoRequest.value !== null) return
  savingAutoRequest.value = follow.id
  try {
    await setAutoRequest(follow, autoRequest)
    toast.success(t(autoRequest ? 'newReleases.autoRequest.on' : 'newReleases.autoRequest.off', { name: follow.name }))
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.autoRequest.failed'))
  } finally {
    savingAutoRequest.value = null
  }
}
async function unfollow(follow: ReleaseFollow) {
  try {
    await remove(follow)
    toast.success(t('newReleases.follow.unfollowed', { name: follow.name }))
    void load()
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.unfollow'))
  }
}
</script>

<template>
  <div class="space-y-3" data-testid="discover-following">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm font-medium">{{ summary }}</p>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" :disabled="followingAll !== null" data-testid="follow-all-authors" @click="followAuthors">
          <LoaderCircle v-if="followingAll === 'author'" class="motion-safe:animate-spin" aria-hidden="true" />
          <UserRound v-else aria-hidden="true" />{{ t('newReleases.followAll.author') }}
        </Button>
        <Button variant="outline" size="sm" :disabled="followingAll !== null" data-testid="follow-all-series" @click="followSeries">
          <LoaderCircle v-if="followingAll === 'series'" class="motion-safe:animate-spin" aria-hidden="true" />
          <Library v-else aria-hidden="true" />{{ t('newReleases.followAll.series') }}
        </Button>
      </div>
    </div>
    <div class="flex flex-col gap-2 sm:flex-row">
      <label class="relative min-w-0 flex-1">
        <span class="sr-only">{{ t('newReleases.following.search') }}</span>
        <Search :size="14" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          class="h-9 w-full rounded-md border border-input bg-background ps-9 pe-2.5 text-sm"
          :placeholder="t('newReleases.following.search')"
          :value="search"
          @input="handleSearch"
        />
      </label>
      <select class="select-field h-9 w-full sm:w-48" :aria-label="t('newReleases.following.kind')" :value="kind" @change="handleKind">
        <option value="all">{{ t('newReleases.following.all') }}</option>
        <option value="author">{{ t('newReleases.following.authors') }}</option>
        <option value="series">{{ t('newReleases.following.series') }}</option>
      </select>
    </div>

    <p v-if="failed" role="alert" class="text-sm text-destructive">{{ t('newReleases.errors.loadFollows') }}</p>
    <p v-else-if="!loading && !items.length" class="text-sm text-muted-foreground">{{ t('newReleases.following.none') }}</p>
    <ul v-if="items.length" class="divide-y divide-border/60 rounded-xl border border-border bg-card/60">
      <li v-for="follow in items" :key="follow.id" class="flex items-center gap-3 px-4 py-2" data-testid="follow-row">
        <UserRound v-if="follow.kind === 'author'" :size="15" class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <Library v-else :size="15" class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm" :title="follow.name">{{ follow.name }}</p>
          <p v-if="follow.kind === 'series' && follow.authorHint" class="truncate text-xs text-muted-foreground">
            {{ t('newReleases.following.seriesBy', { author: follow.authorHint }) }}
          </p>
        </div>
        <ToggleSwitch
          v-if="follow.kind === 'series'"
          :model-value="allSeriesRequested || follow.autoRequest"
          :disabled="allSeriesRequested || savingAutoRequest !== null"
          :aria-label="t('newReleases.autoRequest.named', { name: follow.name })"
          :title="allSeriesRequested ? t('newReleases.autoRequest.allSeries') : t('newReleases.autoRequest.label')"
          data-testid="follow-auto-request"
          @update:model-value="toggleAutoRequest(follow, $event)"
        />
        <Button
          variant="ghost"
          size="icon"
          class="size-8 shrink-0 text-muted-foreground"
          :title="t('newReleases.following.unfollow')"
          :aria-label="t('newReleases.following.unfollowNamed', { name: follow.name })"
          @click="unfollow(follow)"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </li>
    </ul>
    <div v-if="items.length" class="flex items-center justify-between text-xs text-muted-foreground">
      <span>{{ t('newReleases.following.count', { shown: formatNumber(items.length), total: formatNumber(total) }) }}</span>
      <Button v-if="hasMore" variant="outline" size="sm" :disabled="loading" @click="loadMore">{{ t('newReleases.following.more') }}</Button>
    </div>

    <ConfirmDialog
      :open="refollowAsk !== null"
      :title="t('newReleases.followAll.refollow.title')"
      :description="refollowDescription"
      :confirm-label="t('newReleases.followAll.refollow.confirm')"
      :cancel-label="t('newReleases.followAll.refollow.cancel')"
      :busy="refollowing"
      :destructive="false"
      @confirm="confirmRefollow"
      @cancel="cancelRefollow"
    />
  </div>
</template>
