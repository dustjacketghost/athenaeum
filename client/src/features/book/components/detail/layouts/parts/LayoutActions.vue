<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  BookOpen,
  ChevronDown,
  Combine,
  Crown,
  ExternalLink,
  FolderInput,
  Headphones,
  Library,
  Link2,
  MoreVertical,
  RotateCcw,
  Send,
  Trash2,
  TriangleAlert,
  Unlink,
} from '@lucide/vue'
import { FORMAT_TO_GROUP } from '@bookorbit/types'
import BookFormatChip from '@/features/book/components/BookFormatChip.vue'
import BookPeekButton from '@/features/book/components/BookPeekButton.vue'
import BookDownloadButton from '@/features/book/components/BookDownloadButton.vue'
import KoreaderResetHoldNotice from '@/features/koreader/components/KoreaderResetHoldNotice.vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fileFormatKey } from '@/features/book/lib/book-formats'
import { formatBytes as formatFileSize } from '@/lib/formatting'
import { useBookDetailsLayout } from '../context'
import { useLayoutStorygraphRating } from '../storygraph-rating'
import { useEditMetadataSheetOptional } from '../../tabs/sheet/edit-metadata-sheet'
import LayoutStorygraphMenu from './LayoutStorygraphMenu.vue'

/**
 * Fork. Read or Listen, then small icon buttons. `inline` keeps them on one row beside the button (cinematic);
 * otherwise the button spans the column with the icons below it (book spread).
 */
withDefaults(defineProps<{ inline?: boolean }>(), { inline: false })

const ctx = useBookDetailsLayout()
const storygraph = useLayoutStorygraphRating()
// A changed rating reloads the book, so checking waits until the page is not being edited.
const editing = useEditMetadataSheetOptional() !== null
const { t } = useI18n()
const {
  openBook,
  openBookFile,
  handleSendFromMenu,
  handleOpenResetReadingState,
  handleMoveFromMenu,
  handleMergeFromMenu,
  handleLinkFromMenu,
  handleMakeMainFromMenu,
  handleUnlinkFromMenu,
  handleDeleteFromMenu,
  releaseResetHold,
} = ctx

const readLabel = computed(() => (ctx.isPrimaryAudio ? t('book.detail.details.listen') : t('book.detail.details.read')))
const showMoreMenu = computed(
  () =>
    ctx.canManageReadingState ||
    ctx.canEditMetadata ||
    ctx.canMergeBook ||
    ctx.canLinkBook ||
    ctx.canUnlinkBook ||
    ctx.canDeleteBook ||
    unratedLinks.value.length > 0 ||
    showStorygraph.value,
)
const showStorygraph = computed(() => storygraph.visible && !editing)
/** Sites with no rating stay out of Reviews; their links live in this menu instead. */
const unratedLinks = computed(() => {
  const rated = new Set(ctx.communityRatingBadges.map((badge) => badge.key))
  return ctx.providerLinks.filter((link) => !rated.has(link.key))
})

function setReadMenuOpen(open: boolean) {
  ctx.readMenuOpen = open
}

function setMoreMenuOpen(open: boolean) {
  ctx.moreMenuOpen = open
}

function openCollections() {
  ctx.addToCollectionOpen = true
}

function closeMoreMenu() {
  ctx.moreMenuOpen = false
}

function isAudioTrack(format: string | null | undefined): boolean {
  return ctx.isMultiTrackAudio && format != null && FORMAT_TO_GROUP[format as keyof typeof FORMAT_TO_GROUP] === 'audio'
}

const iconButton =
  'flex size-9 shrink-0 items-center justify-center rounded-md border border-input bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const menuItem =
  'flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-start text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-50'
</script>

<template>
  <div>
    <div :class="inline ? 'flex flex-wrap items-center gap-2' : 'flex flex-col gap-3'">
      <div class="flex h-10 overflow-hidden rounded-md shadow-sm" :class="inline ? 'w-full sm:w-60' : 'w-full'" data-test="layout-read">
        <button
          type="button"
          class="flex flex-1 items-center justify-center gap-2 bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          :disabled="!ctx.primaryFile"
          @click="openBook"
        >
          <Headphones v-if="ctx.isPrimaryAudio" class="size-4" aria-hidden="true" />
          <BookOpen v-else class="size-4" aria-hidden="true" />
          {{ readLabel }}
        </button>
        <template v-if="ctx.hasMultipleFiles">
          <div class="w-px shrink-0 bg-primary-foreground/20" />
          <Popover :open="ctx.readMenuOpen" @update:open="setReadMenuOpen">
            <PopoverTrigger as-child>
              <button
                type="button"
                class="flex w-11 shrink-0 items-center justify-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
                :aria-label="t('book.detail.details.chooseFormat')"
                :title="t('book.detail.details.chooseFormat')"
              >
                <ChevronDown class="size-3.5" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent class="w-52 p-1" align="end">
              <button
                v-for="file in ctx.openableFiles"
                :key="file.id"
                type="button"
                class="flex w-full items-center gap-2.5 rounded-xs px-2 py-1.5 text-sm transition-colors hover:bg-muted"
                @click="openBookFile(file)"
              >
                <BookFormatChip :format-key="fileFormatKey(file) ?? '?'" class="shrink-0 rounded-xs px-1.5 py-0.5 text-[10px] tracking-wider" />
                <span class="flex-1 truncate text-left text-xs text-muted-foreground">
                  <template v-if="isAudioTrack(file.format)">{{ t('book.detail.details.audiobook') }}</template>
                  <template v-else>{{ formatFileSize(file.sizeBytes) }}</template>
                </span>
                <span v-if="file.role === 'primary' && !ctx.isMultiTrackAudio" class="shrink-0 text-[10px] font-medium text-primary">{{
                  t('book.detail.details.primary')
                }}</span>
              </button>
            </PopoverContent>
          </Popover>
        </template>
      </div>

      <div class="flex flex-wrap items-center" :class="inline ? 'gap-2' : 'gap-1.5'">
        <BookPeekButton :book-id="ctx.book.id" :files="ctx.peekFiles" />
        <div v-if="ctx.canDownload" class="w-12">
          <BookDownloadButton :files="ctx.book.files" :book-id="ctx.book.id" :format-priority="ctx.book.formatPriority" />
        </div>
        <Tooltip>
          <TooltipTrigger as-child>
            <button type="button" :class="iconButton" :aria-label="t('book.detail.details.collections')" @click="openCollections">
              <Library class="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ t('book.detail.details.collections') }}</TooltipContent>
        </Tooltip>
        <Tooltip v-if="ctx.canSendEmail">
          <TooltipTrigger as-child>
            <button type="button" :class="iconButton" :aria-label="t('book.detail.details.sendViaEmail')" @click="handleSendFromMenu">
              <Send class="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ t('book.detail.details.sendViaEmail') }}</TooltipContent>
        </Tooltip>
        <Popover v-if="showMoreMenu" :open="ctx.moreMenuOpen" @update:open="setMoreMenuOpen">
          <PopoverTrigger as-child>
            <button type="button" :class="iconButton" :aria-label="t('book.detail.details.moreActions')" data-test="layout-more">
              <MoreVertical class="size-3.5" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent class="w-max min-w-44 max-w-[min(18rem,calc(100vw-2rem))] p-1" align="end">
            <button v-if="ctx.canManageReadingState" type="button" :class="menuItem" @click="handleOpenResetReadingState">
              <RotateCcw class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.detail.layouts.resetReadingState') }}
            </button>
            <button
              v-if="ctx.canEditMetadata"
              type="button"
              :class="menuItem"
              :disabled="ctx.book.libraryReadOnly"
              :title="ctx.book.libraryReadOnly ? t('library.readOnly.reason') : undefined"
              @click="handleMoveFromMenu"
            >
              <FolderInput class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.move.action') }}
            </button>
            <button
              v-if="ctx.canMergeBook"
              type="button"
              :class="menuItem"
              :disabled="ctx.book.libraryReadOnly"
              :title="ctx.book.libraryReadOnly ? t('library.readOnly.reason') : undefined"
              @click="handleMergeFromMenu"
            >
              <Combine class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.merge.detailAction') }}
            </button>
            <button v-if="ctx.canLinkBook" type="button" :class="menuItem" @click="handleLinkFromMenu">
              <Link2 class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.editions.addAction') }}
            </button>
            <button v-if="ctx.canMakeMainBook" type="button" :class="menuItem" :disabled="ctx.linkPending" @click="handleMakeMainFromMenu">
              <Crown class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.editions.makeMain') }}
            </button>
            <button v-if="ctx.canUnlinkBook" type="button" :class="menuItem" :disabled="ctx.linkPending" @click="handleUnlinkFromMenu">
              <Unlink class="size-3.5 shrink-0" aria-hidden="true" />
              {{ t('book.editions.remove') }}
            </button>
            <template v-if="unratedLinks.length">
              <div class="my-1 h-px bg-border" />
              <a
                v-for="link in unratedLinks"
                :key="link.key"
                :href="link.url"
                target="_blank"
                rel="noopener noreferrer"
                :class="menuItem"
                data-test="layout-unrated-link"
                @click="closeMoreMenu"
              >
                <ExternalLink class="size-3.5 shrink-0" aria-hidden="true" />
                {{ t('book.detail.details.openIn', { provider: link.label }) }}
              </a>
            </template>
            <template v-if="showStorygraph">
              <div class="my-1 h-px bg-border" />
              <LayoutStorygraphMenu :item-class="menuItem" />
            </template>
            <template v-if="ctx.canDeleteBook">
              <div class="my-1 h-px bg-border" />
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-start text-sm text-destructive transition-colors hover:bg-destructive/10"
                @click="handleDeleteFromMenu"
              >
                <Trash2 class="size-3.5 shrink-0" aria-hidden="true" />
                {{ t('book.detail.layouts.deleteBook') }}
              </button>
            </template>
          </PopoverContent>
        </Popover>
      </div>
    </div>

    <KoreaderResetHoldNotice v-if="ctx.resetHeldDevices.length > 0" class="mt-2" :held="ctx.resetHeldDevices" :release="releaseResetHold" />
    <Tooltip v-if="ctx.koboAnomaly">
      <TooltipTrigger as-child>
        <div class="mt-2 flex cursor-help items-center gap-1.5" tabindex="0">
          <TriangleAlert class="size-3 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="text-[11px] text-amber-500">{{ ctx.koboAnomaly.label }}</p>
        </div>
      </TooltipTrigger>
      <TooltipContent>{{ ctx.koboAnomaly.tooltip }}</TooltipContent>
    </Tooltip>
  </div>
</template>
