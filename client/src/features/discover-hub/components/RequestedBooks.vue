<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { BookOpen, Headphones, LoaderCircle } from '@lucide/vue'
import { DISCOVER_REQUESTED_DAYS, type DiscoverRequestedBook } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import RequestCover from '@/features/book-requests/components/RequestCover.vue'
import RequestStatusBadge from '@/features/book-requests/components/RequestStatusBadge.vue'
import { formatDate, formatList } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'
import { cancelRequests, getRequestedBooks } from '../api/discover-hub'
import { useHubList } from '../composables/useHubList'
import SeriesName from './SeriesName.vue'

/** Fork: what the reader asked for from Discover lately. Book Requests keeps all of it. */
const { t } = useI18n()
const { books, loading, failed, loaded, hasMore, load, drop } = useHubList(getRequestedBooks)
const cancelling = ref<number | null>(null)

onMounted(() => void load())

/** Both formats share one badge while they stand at the same step. */
function statuses(book: DiscoverRequestedBook) {
  return [...new Set(book.requests.map(({ status }) => status))]
}
function has(book: DiscoverRequestedBook, kind: 'ebook' | 'audiobook') {
  return book.requests.some(({ mediaKind }) => mediaKind === kind)
}
function cancellable(book: DiscoverRequestedBook) {
  return book.requests.filter(({ canCancel }) => canCancel).map(({ id }) => id)
}
function requestedOn(book: DiscoverRequestedBook) {
  return formatDate(new Date(book.requestedAt), { month: 'short', day: 'numeric' })
}

async function cancel(book: DiscoverRequestedBook) {
  if (cancelling.value !== null) return
  cancelling.value = book.requests[0]!.id
  try {
    const { failed: refused } = await cancelRequests(cancellable(book))
    if (refused.length) toast.error(t('discoverHub.requested.cancelFailed'))
    else toast.success(t('discoverHub.requested.cancelled', { title: book.title }))
    if (refused.length || book.requests.some(({ canCancel }) => !canCancel)) await load()
    else drop(book)
  } catch (error) {
    toast.error(errorMessage(error, 'discoverHub.requested.cancelFailed'))
  } finally {
    cancelling.value = null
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
  <section class="space-y-3" aria-labelledby="discover-requested">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="discover-requested" class="text-base font-semibold">
        {{ t('discoverHub.requested.title') }}
        <span class="ms-1 text-sm font-normal text-muted-foreground">{{ t('discoverHub.requested.days', { days: DISCOVER_REQUESTED_DAYS }) }}</span>
      </h2>
      <Button variant="outline" size="sm" as-child>
        <RouterLink :to="{ name: 'book-requests', query: { tab: 'mine' } }" data-testid="discover-all-requests">{{
          t('discoverHub.requested.all')
        }}</RouterLink>
      </Button>
    </div>
    <p v-if="loading && !loaded" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
      <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{ t('discover.page.loadingList') }}
    </p>
    <div v-else-if="failed && !books.length" role="status" class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      {{ t('discover.page.listFailed') }}<Button variant="outline" size="sm" @click="retry">{{ t('common.retry') }}</Button>
    </div>
    <p v-else-if="loaded && !books.length" class="text-sm text-muted-foreground">{{ t('discoverHub.requested.empty') }}</p>
    <ul v-if="books.length" class="divide-y divide-border rounded-xl border border-border bg-card/40">
      <li
        v-for="book in books"
        :key="book.requests[0]!.id"
        class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
        data-testid="requested-row"
      >
        <RouterLink
          :to="{ name: 'book-request-detail', params: { id: book.requests[0]!.id }, query: { tab: 'mine' } }"
          class="group flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span class="flex w-9 shrink-0 justify-center">
            <RequestCover :src="book.coverUrl" :media-kind="has(book, 'ebook') ? 'ebook' : 'audiobook'" class="max-h-12 w-9 rounded-sm" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-foreground group-hover:text-primary" :title="book.title">{{ book.title }}</span>
            <SeriesName v-if="book.seriesName" :name="book.seriesName" :index="book.seriesIndex" class="text-xs text-muted-foreground" />
            <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
              <BookOpen v-if="has(book, 'ebook')" class="size-3 shrink-0" role="img" :aria-label="t('newReleases.request.ebook')" />
              <Headphones v-if="has(book, 'audiobook')" class="size-3 shrink-0" role="img" :aria-label="t('newReleases.request.audiobook')" />
              <span class="truncate">{{ formatList(book.authors) }}</span>
              <span class="shrink-0">· {{ requestedOn(book) }}</span>
            </span>
          </span>
        </RouterLink>
        <span class="flex shrink-0 flex-col items-end gap-1">
          <RequestStatusBadge v-for="status in statuses(book)" :key="status" :status="status" />
        </span>
        <span class="flex shrink-0 justify-end sm:w-16">
          <Button
            v-if="cancellable(book).length"
            variant="ghost"
            size="sm"
            class="px-2 text-foreground hover:text-primary sm:px-3"
            :disabled="cancelling !== null"
            :aria-label="t('discoverHub.requested.cancelNamed', { title: book.title })"
            @click="cancel(book)"
          >
            {{ t('common.cancel') }}
          </Button>
        </span>
      </li>
    </ul>
    <div v-if="hasMore" class="flex justify-center">
      <Button variant="outline" size="sm" :disabled="loading" @click="loadMore">{{ t('discover.page.loadMore') }}</Button>
    </div>
  </section>
</template>
