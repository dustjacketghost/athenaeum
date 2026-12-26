<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { Loader2, Trash2, X } from '@lucide/vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { MAX_UNAVAILABLE_BOOK_REFS, type UnavailableBook, type UnavailableBookRef } from '@bookorbit/types'

import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { cleanMissingBooks } from '@/features/tools/api/missing-resources'
import { formatList } from '@/i18n/formatters'
import { getUnavailableBooks } from '../api/unavailable-books'

const props = defineProps<{ books: UnavailableBookRef[] }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const router = useRouter()

const found = ref<UnavailableBook[] | null>(null)
const failed = ref(false)
const removing = ref(false)
const confirmIds = ref<number[]>([])
const coverless = ref(new Set<number>())

const refs = computed(() => props.books.slice(0, MAX_UNAVAILABLE_BOOK_REFS))
const rows = computed(() => {
  if (!found.value) return []
  const byId = new Map(found.value.map((book) => [book.id, book]))
  return refs.value.flatMap((named) => {
    const book = byId.get(named.id) ?? null
    // A toast knows only ids, so a book that is gone by now has nothing to show.
    if (!book && !named.title) return []
    return [{ id: named.id, title: book?.title || named.title, book }]
  })
})
const removableIds = computed(() => rows.value.filter((row) => row.book?.canRemove).map((row) => row.id))
const confirmCopy = computed(() => {
  const [first] = confirmIds.value
  const title = rows.value.find((row) => row.id === first)?.title ?? ''
  const count = confirmIds.value.length
  return {
    title: t('notifications.fork.unavailable.confirmTitle', { count, title }),
    message: t('notifications.fork.unavailable.confirmMessage', { count }),
  }
})

async function load() {
  failed.value = false
  try {
    found.value = await getUnavailableBooks(refs.value.map((book) => book.id))
  } catch {
    failed.value = true
  }
}

void load()

function details(book: UnavailableBook): string {
  return [formatList(book.authors), book.libraryName, book.formats.map((format) => format.toUpperCase()).join(', ')].filter(Boolean).join(' · ')
}

function handleOpenChange(open: boolean) {
  if (!open && confirmIds.value.length === 0) emit('close')
}

function handleClose() {
  emit('close')
}

function handleOpenBook(id: number) {
  void router.push(`/book/${id}`)
  emit('close')
}

function handleCoverError(id: number) {
  coverless.value = new Set(coverless.value).add(id)
}

function handleRemove(id: number) {
  confirmIds.value = [id]
}

function handleRemoveAll() {
  confirmIds.value = removableIds.value
}

function handleCancelRemove() {
  confirmIds.value = []
}

async function handleConfirmRemove() {
  removing.value = true
  try {
    const result = await cleanMissingBooks({ bookIds: confirmIds.value })
    if (result.cleaned > 0) toast.success(t('tools.missingResources.cleaned.missing_books', { count: result.cleaned }))
    if (result.stillOnDisk) toast.info(t('tools.missingResources.stillOnDisk', { count: result.stillOnDisk }))
    confirmIds.value = []
    await load()
  } catch {
    toast.error(t('tools.missingResources.errors.clean'))
  } finally {
    removing.value = false
  }
}
</script>

<template>
  <DialogRoot :open="true" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[60] bg-scrim" />
      <DialogContent
        aria-modal="true"
        class="fixed left-1/2 top-1/2 z-[60] flex max-h-[80dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xl focus:outline-none"
      >
        <header class="flex items-center gap-2 border-b border-border py-2.5 ps-4 pe-2.5">
          <DialogTitle class="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
            {{ t('notifications.scanning.unavailableTitle', { count: refs.length }) }}
          </DialogTitle>
          <DialogDescription class="sr-only">{{ t('notifications.fork.unavailable.description') }}</DialogDescription>
          <Button v-if="removableIds.length > 1" variant="ghost" size="sm" class="text-destructive" @click="handleRemoveAll">
            <Trash2 aria-hidden="true" />
            {{ t('notifications.fork.unavailable.removeAll', { count: removableIds.length }) }}
          </Button>
          <Button variant="ghost" size="icon" class="size-8" :aria-label="t('common.close')" @click="handleClose">
            <X :size="16" aria-hidden="true" />
          </Button>
        </header>

        <div v-if="failed" role="alert" class="flex flex-col items-center gap-3 p-8 text-sm text-muted-foreground">
          {{ t('notifications.fork.unavailable.loadFailed') }}
          <Button variant="outline" size="sm" @click="load">{{ t('common.retry') }}</Button>
        </div>
        <div v-else-if="found === null" role="status" class="flex justify-center p-8">
          <Loader2 class="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
          <span class="sr-only">{{ t('common.loading') }}</span>
        </div>
        <p v-else-if="rows.length === 0" class="p-8 text-center text-sm text-muted-foreground">{{ t('notifications.fork.unavailable.allGone') }}</p>

        <ul v-else class="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          <li v-for="row in rows" :key="row.id" class="flex items-center gap-1 pe-2.5">
            <component
              :is="row.book ? 'button' : 'div'"
              :type="row.book ? 'button' : undefined"
              class="flex min-w-0 flex-1 items-center gap-3 py-2.5 ps-4 text-start"
              :class="
                row.book
                  ? 'cursor-pointer hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
                  : 'opacity-60'
              "
              @click="row.book && handleOpenBook(row.id)"
            >
              <BookCoverImage
                v-if="row.book && !coverless.has(row.id)"
                :book-id="row.id"
                class="h-14 w-10 shrink-0 rounded-xs bg-muted object-cover"
                @error="handleCoverError(row.id)"
              />
              <span v-else class="h-14 w-10 shrink-0 rounded-xs bg-muted" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-foreground">{{ row.title }}</span>
                <span v-if="row.book" class="block truncate text-xs text-muted-foreground">{{ details(row.book) }}</span>
                <span class="block text-xs" :class="row.book?.missing ? 'text-warning' : row.book ? 'text-success' : 'text-muted-foreground'">
                  {{ t(`notifications.fork.unavailable.${row.book?.missing ? 'missing' : row.book ? 'back' : 'removed'}`) }}
                </span>
              </span>
            </component>
            <Tooltip v-if="row.book?.canRemove">
              <TooltipTrigger as-child>
                <Button
                  variant="ghost"
                  size="icon"
                  class="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                  :aria-label="t('notifications.fork.unavailable.remove', { title: row.title })"
                  @click="handleRemove(row.id)"
                >
                  <Trash2 :size="16" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent class="z-[65]">{{ t('notifications.fork.unavailable.removeTooltip') }}</TooltipContent>
            </Tooltip>
          </li>
        </ul>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <ConfirmDialog
    :open="confirmIds.length > 0"
    :title="confirmCopy.title"
    :description="confirmCopy.message"
    :confirm-label="t('notifications.fork.unavailable.confirm')"
    :busy="removing"
    @confirm="handleConfirmRemove"
    @cancel="handleCancelRemove"
  />
</template>
