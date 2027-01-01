<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink, EyeOff, Link2, Loader2, Search, Undo2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { RomanceIoCandidate, RomanceIoLinkedBook } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'
import { linkRomanceIoBook, RomanceIoLinksError, searchRomanceIo } from '../api/romance-io-links.api'

/** One book's way out of the list: pick it from a search, paste its address, or set it aside. */
const props = defineProps<{ book: RomanceIoLinkedBook; ignorable: boolean; ignored: boolean; linkable: boolean }>()
const emit = defineEmits<{ linked: []; ignore: [bookId: number, ignored: boolean] }>()

const { t } = useI18n()
const query = ref(props.book.title ?? '')
const pasted = ref('')
const candidates = ref<RomanceIoCandidate[] | null>(null)
const searching = ref(false)
/** The id or address being linked, so the button pressed is the one that spins. */
const linking = ref<string | null>(null)
const busy = computed(() => searching.value || linking.value !== null)

function failureText(error: unknown, fallback: string): string {
  const status = error instanceof RomanceIoLinksError ? error.status : 0
  if (status === 503) return t('romanceIoLinks.errors.unavailable')
  if (status === 400 || status === 404) return t('romanceIoLinks.errors.noSuchBook')
  return fallback
}

async function handleSearch() {
  const title = query.value.trim()
  if (!title || busy.value) return
  searching.value = true
  try {
    // Someone who typed another title may be after another author's name for it too.
    const author = title === props.book.title?.trim() ? (props.book.authorName ?? '') : ''
    candidates.value = await searchRomanceIo(title, author)
  } catch (error) {
    toast.error(failureText(error, t('romanceIoLinks.errors.search')))
  } finally {
    searching.value = false
  }
}

async function link(target: string) {
  if (!target || busy.value) return
  linking.value = target
  try {
    await linkRomanceIoBook(props.book.bookId, target)
    toast.success(t('romanceIoLinks.linked', { title: props.book.title ?? '' }))
    emit('linked')
  } catch (error) {
    toast.error(failureText(error, t('romanceIoLinks.errors.link')))
  } finally {
    linking.value = null
  }
}

function handleLinkPasted() {
  void link(pasted.value.trim())
}

function handleIgnore() {
  emit('ignore', props.book.bookId, !props.ignored)
}
</script>

<template>
  <div class="mt-3 space-y-2.5 pl-7" data-testid="romance-io-match-panel">
    <a
      v-if="book.url"
      :href="book.url"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
    >
      {{ t('romanceIoLinks.open') }}
      <ExternalLink class="size-3.5" aria-hidden="true" />
    </a>
    <template v-if="linkable">
      <form class="flex gap-2" @submit.prevent="handleSearch">
        <input
          v-model="query"
          type="search"
          maxlength="200"
          :aria-label="t('romanceIoLinks.searchLabel')"
          class="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:ring-2 focus:ring-primary/50 focus:outline-none"
        />
        <Button size="sm" type="submit" :disabled="busy || !query.trim()">
          <Loader2 v-if="searching" class="size-3 animate-spin" aria-hidden="true" />
          <Search v-else class="size-3" aria-hidden="true" />
          {{ t('romanceIoLinks.search') }}
        </Button>
      </form>
      <p v-if="candidates?.length === 0" class="text-xs text-muted-foreground" role="status">{{ t('romanceIoLinks.noResults') }}</p>
      <ul v-else-if="candidates" class="divide-y divide-border/60 rounded-md border border-border/70">
        <li v-for="candidate in candidates" :key="candidate.id" class="flex items-center gap-3 px-3 py-2">
          <div class="min-w-0 flex-1">
            <component
              :is="candidate.url ? 'a' : 'span'"
              :href="candidate.url ?? undefined"
              target="_blank"
              rel="noopener noreferrer"
              class="block truncate text-xs font-medium"
              :class="{ 'hover:underline': candidate.url }"
              >{{ candidate.title }}</component
            >
            <p class="truncate text-[11px] text-muted-foreground">{{ candidate.authors.join(', ') }}</p>
          </div>
          <span v-if="candidate.level !== null" class="text-xs font-semibold tabular-nums">{{
            t('book.detail.editMetadata.romanceIoResult.outOfFive', { level: formatNumber(candidate.level) })
          }}</span>
          <Button size="sm" variant="outline" type="button" :disabled="busy" @click="link(candidate.id)">
            <Loader2 v-if="linking === candidate.id" class="size-3 animate-spin" aria-hidden="true" />
            <Link2 v-else class="size-3" aria-hidden="true" />
            {{ t('romanceIoLinks.link') }}
          </Button>
        </li>
      </ul>
      <form class="flex gap-2" @submit.prevent="handleLinkPasted">
        <input
          v-model="pasted"
          type="text"
          maxlength="500"
          :placeholder="t('romanceIoLinks.paste')"
          :aria-label="t('romanceIoLinks.paste')"
          class="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:ring-2 focus:ring-primary/50 focus:outline-none"
        />
        <Button size="sm" variant="outline" type="submit" :disabled="busy || !pasted.trim()">
          <Loader2 v-if="linking !== null && linking === pasted.trim()" class="size-3 animate-spin" aria-hidden="true" />
          <Link2 v-else class="size-3" aria-hidden="true" />
          {{ t('romanceIoLinks.link') }}
        </Button>
      </form>
    </template>
    <Button v-if="ignorable" size="sm" variant="outline" type="button" :disabled="busy" @click="handleIgnore">
      <Undo2 v-if="ignored" class="size-3" aria-hidden="true" />
      <EyeOff v-else class="size-3" aria-hidden="true" />
      {{ ignored ? t('romanceIoLinks.stopIgnoring') : t('romanceIoLinks.ignore') }}
    </Button>
  </div>
</template>
