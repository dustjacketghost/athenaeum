import { computed, ref } from 'vue'
import type {
  FollowAllResult,
  NewReleaseItem,
  NewReleaseMatchedFollow,
  NewReleasesOverview,
  ReleaseFollow,
  ReleaseFollowKind,
  UpdateNewReleasesUserSettingsPayload,
} from '@bookorbit/types'

import {
  followAllForReleases,
  followForReleases,
  getNewReleases,
  listReleaseFollows,
  setNewReleaseHidden,
  setFollowAutoRequest,
  saveNewReleasesSettings,
  unfollowForReleases,
} from '../api/new-releases'

export const FOLLOW_PAGE_SIZE = 50

const RELEASE_VIEWS = ['covers', 'list', 'calendar'] as const
export type ReleaseView = (typeof RELEASE_VIEWS)[number]
const VIEW_KEY = 'bookorbit.newReleases.view'

const RELEASE_DAY_VIEWS = ['covers', 'list'] as const
export type ReleaseDayView = (typeof RELEASE_DAY_VIEWS)[number]
const DAY_VIEW_KEY = 'bookorbit.newReleases.dayView'

function readView<View extends string>(key: string, views: readonly [View, ...View[]]): View {
  try {
    const saved = localStorage.getItem(key)
    return views.find((view) => view === saved) ?? views[0]
  } catch {
    return views[0]
  }
}

function saveView(key: string, view: string): void {
  try {
    localStorage.setItem(key, view)
  } catch {
    // A view that cannot be remembered still applies now.
  }
}

/** The last view this browser used; per viewer, so it lives in the browser. */
export function readReleaseView(): ReleaseView {
  return readView(VIEW_KEY, RELEASE_VIEWS)
}
export function saveReleaseView(view: ReleaseView): void {
  saveView(VIEW_KEY, view)
}

/** How the calendar shows the books of the picked day. */
export function readReleaseDayView(): ReleaseDayView {
  return readView(DAY_VIEW_KEY, RELEASE_DAY_VIEWS)
}
export function saveReleaseDayView(view: ReleaseDayView): void {
  saveView(DAY_VIEW_KEY, view)
}

/** Whether a release date has passed, by the local calendar. */
export function isReleased(releaseDate: string, today: Date = new Date()): boolean {
  return parseReleaseDate(releaseDate) <= new Date(today.getFullYear(), today.getMonth(), today.getDate())
}

export interface ReleaseDayGroup {
  day: string
  date: Date
  items: NewReleaseItem[]
}

/** YYYY-MM-DD as a local date, so a release never shows as the day before in a western time zone. */
export function parseReleaseDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year!, month! - 1, day!)
}

/** Releases grouped by the day they come out, soonest first. The list arrives sorted. */
export function groupByDay(items: readonly NewReleaseItem[]): ReleaseDayGroup[] {
  const groups: ReleaseDayGroup[] = []
  for (const item of items) {
    const last = groups.at(-1)
    if (last?.day === item.releaseDate) last.items.push(item)
    else groups.push({ day: item.releaseDate, date: parseReleaseDate(item.releaseDate), items: [item] })
  }
  return groups
}

export function useNewReleases() {
  const overview = ref<NewReleasesOverview | null>(null)
  const loading = ref(false)
  const failed = ref(false)

  const groups = computed(() => groupByDay(overview.value?.items ?? []))
  const followTotal = computed(() => (overview.value ? overview.value.followCounts.author + overview.value.followCounts.series : 0))
  const anySource = computed(() => {
    const sources = overview.value?.sources
    return !!sources && (sources.hardcover || sources.audible || sources.google)
  })

  /** Fork: a request and its Undo each read the list again, and only the newest answer counts. */
  let latest = 0
  async function load(): Promise<void> {
    const run = ++latest
    loading.value = true
    try {
      const next = await getNewReleases()
      if (run !== latest) return
      overview.value = next
      failed.value = false
    } catch {
      if (run === latest) failed.value = true
    } finally {
      if (run === latest) loading.value = false
    }
  }

  async function hide(item: NewReleaseItem): Promise<void> {
    await setNewReleaseHidden(item.id, true)
    if (!overview.value) return
    overview.value = {
      ...overview.value,
      items: overview.value.items.filter((entry) => entry.id !== item.id),
    }
  }

  /** Fork: takes a book just requested off at once, whatever the next load brings. */
  function removeWork(workKey: string): void {
    if (!overview.value) return
    overview.value = { ...overview.value, items: overview.value.items.filter((entry) => entry.workKey !== workKey) }
  }

  async function unhide(item: NewReleaseItem): Promise<void> {
    await setNewReleaseHidden(item.id, false)
    await load()
  }

  async function followAll(kind: ReleaseFollowKind, includeUnfollowed = false): Promise<FollowAllResult> {
    const result = await followAllForReleases(kind, includeUnfollowed)
    await load()
    return result
  }

  /** Fetched again afterwards: a shorter period lists fewer books, and the delivery in effect may change. */
  async function saveSettings(settings: UpdateNewReleasesUserSettingsPayload): Promise<void> {
    await saveNewReleasesSettings(settings)
    await load()
  }

  /**
   * Fork. Stops following the author or series a book is listed for. Books listed only because of
   * it leave the list at once; a book another follow still matches stays, without this reason.
   */
  async function unfollow(follow: NewReleaseMatchedFollow): Promise<void> {
    await unfollowForReleases(follow.id)
    if (!overview.value) return
    const counts = overview.value.followCounts
    overview.value = {
      ...overview.value,
      followCounts: { ...counts, [follow.kind]: Math.max(0, counts[follow.kind] - 1) },
      items: overview.value.items
        .map((entry) => ({ ...entry, matchedFollows: entry.matchedFollows.filter((matched) => matched.id !== follow.id) }))
        .filter((entry) => entry.matchedFollows.length > 0),
    }
  }

  /** Fork. Undo for `unfollow`: follows again, then lists afresh, since the follow has a new id. */
  async function refollow(follow: NewReleaseMatchedFollow, ids: { authorId?: number; seriesId?: number }): Promise<void> {
    await followForReleases({ kind: follow.kind, name: follow.name, ...ids })
    await load()
  }

  return {
    overview,
    loading,
    failed,
    groups,
    followTotal,
    anySource,
    load,
    hide,
    removeWork,
    unhide,
    followAll,
    saveSettings,
    unfollow,
    refollow,
  }
}

/** The Following tab: a searchable, paged list of what this user follows. */
export function useReleaseFollowList() {
  const items = ref<ReleaseFollow[]>([])
  const total = ref(0)
  const kind = ref<ReleaseFollowKind | 'all'>('all')
  const search = ref('')
  const loading = ref(false)
  const failed = ref(false)
  let generation = 0
  /** Follows saved while a page was loading, which that page may still show as they were before. */
  const savedSinceLoad = new Map<number, ReleaseFollow>()

  async function load(append = false): Promise<void> {
    const current = ++generation
    savedSinceLoad.clear()
    loading.value = true
    try {
      const page = await listReleaseFollows({
        kind: kind.value === 'all' ? undefined : kind.value,
        search: search.value.trim() || undefined,
        offset: append ? items.value.length : 0,
        limit: FOLLOW_PAGE_SIZE,
      })
      if (current !== generation) return
      const fresh = page.items.map((entry) => savedSinceLoad.get(entry.id) ?? entry)
      items.value = append ? [...items.value, ...fresh] : fresh
      total.value = page.total
      failed.value = false
    } catch {
      if (current === generation) failed.value = true
    } finally {
      if (current === generation) loading.value = false
    }
  }

  async function remove(follow: ReleaseFollow): Promise<void> {
    await unfollowForReleases(follow.id)
    items.value = items.value.filter((entry) => entry.id !== follow.id)
    total.value = Math.max(0, total.value - 1)
  }

  async function setAutoRequest(follow: ReleaseFollow, autoRequest: boolean): Promise<void> {
    const saved = await setFollowAutoRequest(follow.id, autoRequest)
    savedSinceLoad.set(saved.id, saved)
    items.value = items.value.map((entry) => (entry.id === saved.id ? saved : entry))
  }

  const hasMore = computed(() => items.value.length < total.value)

  return { items, total, kind, search, loading, failed, hasMore, load, remove, setAutoRequest }
}
