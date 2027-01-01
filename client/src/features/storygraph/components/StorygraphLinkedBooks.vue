<script setup lang="ts">
import LinkedBooksPager from '@/components/linked-books/LinkedBooksPager.vue'
import LinkedBooksToolbar from '@/components/linked-books/LinkedBooksToolbar.vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { onActivated, onMounted, reactive, ref, watch } from 'vue'
import { ChevronDown, ChevronUp, CheckCircle2, AlertCircle, Clock, ExternalLink, HelpCircle, Loader2, RefreshCw, Link2, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { StorygraphEdition, StorygraphLinkedBook, StorygraphLinkView, StorygraphLookupFailure } from '@bookorbit/types'
import {
  cancelStorygraphPendingLink,
  fetchStorygraphEditions,
  linkStorygraphBook,
  rematchStorygraphBook,
  setStorygraphEdition,
} from '../api/storygraph.api'
import { refreshStorygraphBookRating } from '../api/storygraph-ratings.api'
import { isStorygraphGuess, useStorygraphLinks } from '../composables/useStorygraphLinks'
import { useStorygraphSync } from '../composables/useStorygraphSync'
import StorygraphGuessActions from './StorygraphGuessActions.vue'

defineProps<{ showSite?: boolean }>()
const emit = defineEmits<{ paged: [] }>()

const TABS: Array<{ value: StorygraphLinkView; label: string }> = [
  { value: 'review', label: 'Needs a look' },
  { value: 'linked', label: 'Linked' },
]

function storygraphBookUrl(id: string): string {
  return `https://app.thestorygraph.com/books/${id}`
}

const books = ref<StorygraphLinkedBook[]>([])
const loading = ref(true)
const loadError = ref(false)
const expandedBookId = ref<number | null>(null)
const linkInputs = reactive<Record<number, string>>({})
const linking = reactive<Record<number, boolean>>({})
const rematching = reactive<Record<number, boolean>>({})
const editionsByBookId = reactive<Record<number, StorygraphEdition[]>>({})
const loadingEditions = reactive<Record<number, boolean>>({})
const cancelling = reactive<Record<number, boolean>>({})
const settingEdition = reactive<Record<number, boolean>>({})

const { view, search, page, pageSize, counts, total, emptyLabel, setView, setSearch, setPage, fetchPage, accept } = useStorygraphLinks(() => {
  expandedBookId.value = null
  void reload()
})

function handlePage(next: number) {
  setPage(next)
  emit('paged')
}

onMounted(async () => {
  await loadBooks()
})

// Tools keeps the page between visits, and a ratings check may have linked books meanwhile.
let opened = false
onActivated(() => {
  if (opened) void reload()
  opened = true
})

// A bulk sync can link books after this list was fetched, leaving rows stuck on
// "Not linked yet" until a manual refresh, so reload whenever a run finishes. The refresh is
// silent: toggling the loading state would swap the list for the spinner and collapse
// whatever row the user is mid-interaction with.
const { lastRunSummary } = useStorygraphSync()
watch(lastRunSummary, async (summary) => {
  if (summary) await loadBooks({ silent: true })
})

// Swallows its own failures (loadError drives the UI) so post-action refreshes can't
// bubble into callers' try/catch and misattribute a reload failure to the action itself.
// The request id guards against concurrent reloads (mount, post-action, post-run) resolving
// out of order and clobbering newer results with stale ones.
let loadRequestId = 0
async function loadBooks(options?: { silent?: boolean }): Promise<void> {
  const requestId = ++loadRequestId
  if (!options?.silent) loading.value = true
  loadError.value = false
  try {
    const result = await fetchPage()
    if (requestId === loadRequestId) books.value = accept(result)
  } catch {
    if (requestId === loadRequestId) loadError.value = true
  } finally {
    if (requestId === loadRequestId && !options?.silent) loading.value = false
  }
}

function reload(): Promise<void> {
  return loadBooks({ silent: true })
}

async function handleRetryLoadBooks(): Promise<void> {
  await loadBooks()
}

// One at a time per book: a slow search that finishes last would undo a link made meanwhile.
function isMatching(bookId: number): boolean {
  return Boolean(linking[bookId] || rematching[bookId] || settingEdition[bookId])
}

function toggleExpanded(bookId: number) {
  expandedBookId.value = expandedBookId.value === bookId ? null : bookId
}

// StoryGraph reports match methods as lowercase slugs; present them with real casing.
const MATCH_METHOD_LABELS: Record<string, string> = {
  isbn: 'ISBN',
  title: 'Title',
  cached: 'Cached',
  manual: 'Manual',
}

function matchMethodLabel(method: string): string {
  return MATCH_METHOD_LABELS[method] ?? method
}

function hasProblem(book: StorygraphLinkedBook): boolean {
  return book.pendingLink ? book.pendingLink.status === 'not_found' : Boolean(book.matchError)
}

function statusClass(book: StorygraphLinkedBook): string {
  if (hasProblem(book)) return 'text-destructive'
  if (isStorygraphGuess(book)) return 'text-warning'
  return book.storygraphBookId && !book.pendingLink ? 'text-green-600' : 'text-muted-foreground'
}

function statusLabel(book: StorygraphLinkedBook): string {
  if (book.pendingLink) return book.pendingLink.status === 'waiting' ? 'Link waiting' : 'Link not found'
  if (book.matchError === 'no_match') return 'Not found'
  if (isStorygraphGuess(book)) return 'Best guess'
  if (book.matchError) return `Error: ${book.matchError}`
  if (book.storygraphBookId) return `Linked${book.matchMethod ? ` (${matchMethodLabel(book.matchMethod)})` : ''}`
  return 'Not linked yet'
}

const FAILURE_MESSAGES: Record<StorygraphLookupFailure, string> = {
  not_connected: 'Connect StoryGraph first',
  session_expired: 'StoryGraph signed you out. Paste fresh cookies in Settings.',
  unavailable: 'StoryGraph is turning requests away right now. Try again later.',
  not_found: 'Could not find that StoryGraph book',
}

// The rating saved so far may belong to the book this one used to be linked to. Best effort:
// ratings can be switched off, and the next daily check reads it otherwise.
function refreshRating(bookId: number) {
  refreshStorygraphBookRating(bookId).catch(() => {})
}

async function handleLink(book: StorygraphLinkedBook) {
  const input = (linkInputs[book.bookId] ?? '').trim()
  if (!input) {
    toast.error('Paste a StoryGraph URL or book id first')
    return
  }
  linking[book.bookId] = true
  try {
    const result = await linkStorygraphBook(book.bookId, input)
    if (result.success) {
      toast.success(`Linked: ${result.title || result.storygraphBookId}`)
      linkInputs[book.bookId] = ''
      delete editionsByBookId[book.bookId]
      refreshRating(book.bookId)
      await loadBooks()
    } else if (result.saved) {
      toast.info(result.reason === 'session_expired' ? 'Link saved. StoryGraph cookies expired.' : 'Link saved, waiting for StoryGraph')
      linkInputs[book.bookId] = ''
      await reload()
    } else {
      toast.error(FAILURE_MESSAGES[result.reason ?? 'not_found'])
    }
  } catch {
    toast.error('Failed to link StoryGraph book')
  } finally {
    linking[book.bookId] = false
  }
}

async function handleCancelLink(book: StorygraphLinkedBook) {
  cancelling[book.bookId] = true
  try {
    await cancelStorygraphPendingLink(book.bookId)
    await reload()
  } catch {
    toast.error('Failed to forget the link')
  } finally {
    cancelling[book.bookId] = false
  }
}

async function handleRematch(book: StorygraphLinkedBook) {
  rematching[book.bookId] = true
  try {
    const { result } = await rematchStorygraphBook(book.bookId)
    if (result === 'synced') toast.success('Re-matched and synced with StoryGraph')
    else if (result === 'matched') toast.success('Matched with StoryGraph')
    else if (result === 'failed') toast.error('StoryGraph re-match failed, check the server logs')
    else if (result === 'skipped') toast.info('StoryGraph sync is not connected for your account')
    else if (result === 'not_found') toast.info('StoryGraph has no match for this book')
    else toast.error(FAILURE_MESSAGES[result])
    if (result === 'synced' || result === 'matched') refreshRating(book.bookId)
    delete editionsByBookId[book.bookId]
    await loadBooks()
  } catch {
    toast.error('Failed to re-match with StoryGraph')
  } finally {
    rematching[book.bookId] = false
  }
}

async function loadEditions(book: StorygraphLinkedBook) {
  if (editionsByBookId[book.bookId]) return
  loadingEditions[book.bookId] = true
  try {
    editionsByBookId[book.bookId] = await fetchStorygraphEditions(book.bookId)
  } finally {
    loadingEditions[book.bookId] = false
  }
}

async function handleSetEdition(book: StorygraphLinkedBook, edition: StorygraphEdition) {
  settingEdition[book.bookId] = true
  try {
    const { success } = await setStorygraphEdition(book.bookId, edition.id)
    if (success) {
      toast.success(`Switched to ${edition.format}`)
      delete editionsByBookId[book.bookId]
      refreshRating(book.bookId)
      await loadBooks()
    } else {
      toast.error('Failed to switch edition')
    }
  } catch {
    toast.error('Failed to switch edition')
  } finally {
    settingEdition[book.bookId] = false
  }
}
</script>

<template>
  <div class="border border-border rounded-lg bg-card px-4 py-4 md:px-5 md:py-5 shadow-xs space-y-4">
    <LinkedBooksToolbar
      site="StoryGraph"
      :show-site="showSite"
      :tabs="TABS"
      :view="view"
      :search="search"
      :counts="counts"
      @update:view="setView"
      @update:search="setSearch"
    />

    <div v-if="loading" class="flex items-center gap-2 text-xs text-muted-foreground py-4">
      <Loader2 class="size-3.5 animate-spin" />
      Loading books...
    </div>

    <div v-else-if="loadError" class="flex items-center gap-2 text-xs text-destructive py-2">
      <AlertCircle class="size-3.5 shrink-0" />
      Failed to load books.
      <Button variant="link" size="sm" type="button" class="h-auto p-0" @click="handleRetryLoadBooks">Retry</Button>
    </div>

    <div v-else-if="books.length === 0" class="text-xs text-muted-foreground py-2">{{ emptyLabel }}</div>

    <div v-else class="divide-y divide-border/60">
      <div v-for="book in books" :key="book.bookId" class="py-2.5">
        <button type="button" class="flex w-full items-center justify-between gap-2 text-left" @click="toggleExpanded(book.bookId)">
          <div class="min-w-0">
            <p class="text-sm truncate">{{ book.title ?? 'Untitled' }}</p>
            <p class="text-xs text-muted-foreground truncate">{{ book.authorName ?? 'Unknown author' }}</p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="flex items-center gap-1 text-xs" :class="statusClass(book)">
              <AlertCircle v-if="hasProblem(book)" class="size-3.5" />
              <Clock v-else-if="book.pendingLink" class="size-3.5" />
              <HelpCircle v-else-if="isStorygraphGuess(book)" class="size-3.5" />
              <CheckCircle2 v-else-if="book.storygraphBookId" class="size-3.5" />
              <HelpCircle v-else class="size-3.5" />
              {{ statusLabel(book) }}
            </span>
            <ChevronUp v-if="expandedBookId === book.bookId" class="size-3.5 text-muted-foreground" />
            <ChevronDown v-else class="size-3.5 text-muted-foreground" />
          </div>
        </button>

        <div v-if="expandedBookId === book.bookId" class="mt-3 space-y-3 pl-1">
          <div v-if="book.pendingLink" class="flex items-center gap-1 text-xs" :class="statusClass(book)">
            <a
              :href="storygraphBookUrl(book.pendingLink.storygraphBookId)"
              target="_blank"
              rel="noopener"
              class="inline-flex min-w-0 items-center gap-1.5 hover:underline"
            >
              New link
              <ExternalLink class="size-3.5 shrink-0" />
            </a>
            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  type="button"
                  aria-label="Forget this link"
                  class="inline-grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                  :disabled="cancelling[book.bookId]"
                  @click="handleCancelLink(book)"
                >
                  <X class="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Forget this link</TooltipContent>
            </Tooltip>
          </div>
          <StorygraphGuessActions
            v-else-if="isStorygraphGuess(book)"
            :book-id="book.bookId"
            :storygraph-book-id="book.storygraphBookId!"
            :url="storygraphBookUrl(book.storygraphBookId!)"
            :disabled="isMatching(book.bookId)"
            @changed="reload"
          />
          <div class="flex gap-2">
            <input
              v-model="linkInputs[book.bookId]"
              type="text"
              placeholder="Paste a StoryGraph URL or book ID"
              class="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <Button
              size="sm"
              type="button"
              :variant="isStorygraphGuess(book) ? 'outline' : 'default'"
              :disabled="isMatching(book.bookId)"
              @click="handleLink(book)"
            >
              <Loader2 v-if="linking[book.bookId]" class="size-3 animate-spin" />
              <Link2 v-else class="size-3" />
              Link
            </Button>
          </div>

          <Button
            v-if="!isStorygraphGuess(book)"
            variant="outline"
            size="sm"
            type="button"
            :disabled="isMatching(book.bookId)"
            @click="handleRematch(book)"
          >
            <Loader2 v-if="rematching[book.bookId]" class="size-3 animate-spin" />
            <RefreshCw v-else class="size-3" />
            Try auto-match
          </Button>

          <div v-if="book.storygraphBookId && !isStorygraphGuess(book)">
            <Button
              variant="outline"
              size="sm"
              v-if="!editionsByBookId[book.bookId]"
              type="button"
              :disabled="loadingEditions[book.bookId]"
              @click="loadEditions(book)"
            >
              <Loader2 v-if="loadingEditions[book.bookId]" class="size-3 animate-spin" />
              View editions
            </Button>

            <div v-else class="space-y-1.5">
              <p v-if="editionsByBookId[book.bookId]!.length === 0" class="text-xs text-muted-foreground">No editions found.</p>
              <div
                v-for="edition in editionsByBookId[book.bookId]"
                :key="edition.id"
                class="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/40 px-2.5 py-1.5"
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <img
                    v-if="edition.coverUrl"
                    :src="edition.coverUrl"
                    alt=""
                    class="h-12 w-8 shrink-0 rounded-sm object-cover border border-border/60"
                    loading="lazy"
                  />
                  <div class="min-w-0 space-y-0.5">
                    <p class="text-xs truncate">
                      <span v-if="edition.title" class="font-medium">{{ edition.title }} · </span>
                      {{ edition.format }}
                      <span v-if="edition.pages" class="text-muted-foreground">· {{ edition.pages }} pages</span>
                      <span v-if="edition.language" class="text-muted-foreground">· {{ edition.language }}</span>
                    </p>
                    <p class="text-[11px] text-muted-foreground break-words">
                      <span v-if="edition.publisher">{{ edition.publisher }}</span>
                      <span v-if="edition.publisher && edition.publicationDate"> · </span>
                      <span v-if="edition.publicationDate">{{ edition.publicationDate }}</span>
                      <span v-if="(edition.publisher || edition.publicationDate) && edition.isbn"> · </span>
                      <span v-if="edition.isbn">ISBN {{ edition.isbn }}</span>
                    </p>
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <a
                    :href="storygraphBookUrl(edition.id)"
                    target="_blank"
                    rel="noopener"
                    title="Open on StoryGraph"
                    aria-label="Open on StoryGraph"
                    class="flex items-center justify-center p-1.5 rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  >
                    <ExternalLink class="size-3.5" />
                  </a>
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    :disabled="isMatching(book.bookId) || edition.id === book.storygraphBookId"
                    @click="handleSetEdition(book, edition)"
                  >
                    {{ edition.id === book.storygraphBookId ? 'Current' : 'Use this' }}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <LinkedBooksPager v-if="!loading && !loadError" :page="page" :page-size="pageSize" :total="total" @update:page="handlePage" />
  </div>
</template>
