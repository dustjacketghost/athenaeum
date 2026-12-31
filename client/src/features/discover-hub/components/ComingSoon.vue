<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { CalendarClock, CalendarDays, LayoutGrid, List, LoaderCircle } from '@lucide/vue'
import type { DiscoverSuggestion, NewReleaseItem, NewReleaseMatchedFollow } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import DiscoveryDetailsSheet from '@/features/discover/components/DiscoveryDetailsSheet.vue'
import DiscoveryGrid from '@/features/discover/components/DiscoveryGrid.vue'
import { useDiscoveryAccess } from '@/features/discover/composables/useDiscovery'
import { useDiscoveryMarks } from '@/features/discover/composables/useDiscoveryMarks'
import { useCanRequestFromDiscovery, useDiscoveryRequests } from '@/features/discover/composables/useDiscoveryRequests'
import { getNewReleaseDetails } from '@/features/new-releases/api/new-releases'
import NewReleasesCalendar from '@/features/new-releases/components/NewReleasesCalendar.vue'
import {
  isReleased,
  readReleaseDayView,
  readReleaseView,
  saveReleaseDayView,
  saveReleaseView,
  useNewReleases,
  type ReleaseDayView,
  type ReleaseView,
} from '@/features/new-releases/composables/useNewReleases'
import { formatDate } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'
import { useDiscoverCover } from '../composables/useDiscoverCover'
import { onDiscoverRequestChange } from '../composables/useDiscoverRequest'
import { asReleaseSuggestion, releaseOf, withDetails, type ReleaseSuggestion } from '../lib/release-suggestion'
import CalendarDayBooks from './CalendarDayBooks.vue'
import ReleaseList from './ReleaseList.vue'
import ViewSwitch from './ViewSwitch.vue'

/** Fork: Coming soon inside Discover: books on the way from followed authors and series, by release day. */
const emit = defineEmits<{ follow: [] }>()
const { t } = useI18n()
const { overview, loading, failed, groups, followTotal, anySource, load, hide, removeWork, unhide, unfollow, refollow } = useNewReleases()
const { noteHidden } = useDiscoveryMarks()
const { styled } = useDiscoverCover()
const canRequest = useCanRequestFromDiscovery()
const canSave = useDiscoveryAccess('page', false)
const view = shallowRef<ReleaseView>(readReleaseView())
const dayView = shallowRef<ReleaseDayView>(readReleaseDayView())
const selected = shallowRef<ReleaseSuggestion | null>(null)
/** Asked-for books are off this list, so only the open card needs to know how its requests are going. */
const opened = computed<DiscoverSuggestion[]>(() => (selected.value ? [selected.value] : []))
const { requestsFor, markRequested } = useDiscoveryRequests(opened, canRequest)

const VIEWS = [
  { id: 'covers', icon: LayoutGrid, label: 'discoverHub.covers' },
  { id: 'list', icon: List, label: 'discoverHub.list' },
  { id: 'calendar', icon: CalendarDays, label: 'newReleases.view.calendar' },
] as const
const DAY_VIEWS = [VIEWS[0], VIEWS[1]] as const

const days = computed(() =>
  groups.value.map(({ day, date, items }) => ({
    day,
    out: isReleased(day),
    weekday: formatDate(date, { weekday: 'short' }),
    number: formatDate(date, { day: 'numeric' }),
    month: formatDate(date, { month: 'short' }),
    label: formatDate(date, { dateStyle: 'full' }),
    items: items.map((release) => asReleaseSuggestion(release, styled.value)),
  })),
)
const listed = computed(() => days.value.flatMap(({ items }) => items))

onMounted(load)
watch(view, saveReleaseView)
watch(dayView, saveReleaseDayView)
onDiscoverRequestChange((workKey, requested) => {
  if (requested) removeWork(workKey)
  void load()
})

async function open(item: DiscoverSuggestion) {
  const release = releaseOf(item)
  if (!release) return
  const { workKey } = item
  selected.value = { ...(item as ReleaseSuggestion), loadingDetails: true }
  const details = await getNewReleaseDetails(release.id).catch(() => null)
  if (selected.value?.workKey === workKey) selected.value = withDetails(selected.value, details)
}
function close() {
  selected.value = null
}

async function dismiss(item: DiscoverSuggestion) {
  const release = releaseOf(item)
  if (!release) return
  try {
    await hide(release)
    noteHidden(item.workKey, true)
    toast(t('newReleases.item.hidden', { title: item.title }), {
      duration: 8000,
      action: { label: t('common.undo'), onClick: () => void showAgain(release, item.workKey) },
    })
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.hide'))
  }
}
async function showAgain(release: NewReleaseItem, workKey: string) {
  try {
    await unhide(release)
    noteHidden(workKey, false)
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.hide'))
  }
}

/** The ids a follow was made with, so Undo follows the same author or series again. */
function followIds(release: NewReleaseItem, follow: NewReleaseMatchedFollow): { authorId?: number; seriesId?: number } {
  if (follow.kind === 'series') return release.seriesId ? { seriesId: release.seriesId } : {}
  const authorId = release.authorLinks.find((link) => link.name.toLowerCase() === follow.name.toLowerCase())?.authorId
  return authorId ? { authorId } : {}
}
async function stopFollowing(item: DiscoverSuggestion, follow: NewReleaseMatchedFollow) {
  const release = releaseOf(item)
  if (!release) return
  try {
    await unfollow(follow)
    toast(t('newReleases.follow.unfollowed', { name: follow.name }), {
      duration: 8000,
      action: { label: t('common.undo'), onClick: () => void followAgain(follow, followIds(release, follow)) },
    })
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.unfollow'))
  }
}
async function followAgain(follow: NewReleaseMatchedFollow, ids: { authorId?: number; seriesId?: number }) {
  try {
    await refollow(follow, ids)
  } catch (error) {
    toast.error(errorMessage(error, 'newReleases.errors.follow'))
  }
}
function chooseFollows() {
  emit('follow')
}
</script>

<template>
  <div>
    <p v-if="loading && !overview" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
      <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{ t('common.loading') }}
    </p>
    <div v-else-if="failed && !overview" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      {{ t('discover.page.listFailed') }}<Button variant="outline" size="sm" @click="load">{{ t('common.retry') }}</Button>
    </div>
    <template v-else-if="overview">
      <p v-if="!anySource" class="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" data-testid="coming-soon-no-sources">
        {{ t('newReleases.noSources') }}
      </p>
      <div class="flex min-h-8 items-center gap-3">
        <p v-if="overview.pendingChecks > 0" role="status" class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <LoaderCircle class="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />{{
            t('newReleases.pending', { count: overview.pendingChecks })
          }}
        </p>
        <ViewSwitch v-model="view" class="ms-auto" :choices="VIEWS" :label="t('discoverHub.view')" test-prefix="coming-soon" />
      </div>

      <NewReleasesCalendar v-if="view === 'calendar'" class="mt-2" :items="overview.items">
        <template #actions>
          <ViewSwitch v-model="dayView" :choices="DAY_VIEWS" :label="t('discoverHub.view')" test-prefix="calendar-day" />
        </template>
        <template #day="{ day, items }">
          <CalendarDayBooks :day="day" :items="items" :list="dayView === 'list'" @select="open" @dismiss="dismiss" />
        </template>
      </NewReleasesCalendar>
      <div
        v-else-if="!days.length"
        class="mt-3 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center"
        data-testid="coming-soon-empty"
      >
        <CalendarClock class="size-6 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm text-muted-foreground">{{ t(followTotal ? 'newReleases.empty.nothingTitle' : 'newReleases.empty.noFollowsTitle') }}</p>
        <Button v-if="!followTotal" variant="outline" size="sm" @click="chooseFollows">{{ t('discoverHub.chooseFollows') }}</Button>
      </div>
      <ReleaseList v-else-if="view === 'list'" class="mt-3" :items="listed" @select="open" @dismiss="dismiss" />
      <div v-else class="space-y-7">
        <section
          v-for="group in days"
          :key="group.day"
          class="grid gap-x-5 gap-y-1 sm:grid-cols-[5.5rem_minmax(0,1fr)]"
          :aria-label="group.label"
          data-testid="coming-soon-day"
        >
          <h2 class="flex items-baseline gap-2 sm:flex-col sm:items-center sm:gap-0 sm:pt-6">
            <span class="text-sm text-muted-foreground">{{ group.weekday }}</span>
            <span class="text-xl leading-tight font-semibold tabular-nums sm:text-3xl">{{ group.number }}</span>
            <span class="text-center text-sm text-primary">{{ group.out ? t('newReleases.item.released') : group.month }}</span>
          </h2>
          <DiscoveryGrid :items="group.items" @select="open" @dismiss="dismiss" />
        </section>
      </div>
    </template>
    <DiscoveryDetailsSheet
      :item="selected"
      :can-request="canRequest"
      :requests="requestsFor(selected)"
      :can-save="canSave"
      @close="close"
      @requested="markRequested"
      @dismiss="dismiss"
      @unfollow="stopFollowing"
    />
  </div>
</template>
