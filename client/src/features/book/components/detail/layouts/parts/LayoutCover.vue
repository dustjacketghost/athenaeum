<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Pencil } from '@lucide/vue'
import BookCoverArtwork from '@/features/book/components/BookCoverArtwork.vue'
import BookCoverSurface from '@/features/book/components/BookCoverSurface.vue'
import BookCoverStack from '@/features/book/components/detail/details/BookCoverStack.vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBookDetailsLayout } from '../context'

/** Fork. The book's cover for the spread and cinematic layouts: the ebook and audiobook stack when both exist. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { handleCoverClick, handleCoverStackOpen, handleCoverLoad, handleCoverError, openEditCover } = ctx
</script>

<template>
  <div class="w-full">
    <BookCoverStack
      v-if="ctx.showCoverStack"
      :book="ctx.book"
      :face="ctx.isFaceAudio ? 'audio' : 'ebook'"
      :editable="ctx.canEditMetadata"
      @open="handleCoverStackOpen"
      @edit="openEditCover"
    />
    <BookCoverSurface
      v-else
      class="book-cover-surface--spine-fitted group relative w-full overflow-hidden rounded-lg shadow-xl shadow-black/50"
      :disable-spine="ctx.isFaceAudio"
      :is-comic="ctx.isPrimaryComic"
      :class="ctx.canOpenCoverLightbox ? 'cursor-zoom-in' : ''"
      :style="{ aspectRatio: ctx.detailCoverAspectRatio }"
    >
      <button
        v-if="ctx.canOpenCoverLightbox"
        type="button"
        class="absolute inset-0 z-[4] cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        :aria-label="t('book.detail.details.viewCover')"
        @click="handleCoverClick"
      />
      <Tooltip v-if="ctx.canEditMetadata">
        <TooltipTrigger as-child>
          <button
            class="absolute top-1.5 right-1.5 z-10 rounded-xs bg-black/50 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            :aria-label="t('book.detail.details.editCover')"
            @click.stop="openEditCover"
          >
            <Pencil class="size-3" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ t('book.detail.details.editCover') }}</TooltipContent>
      </Tooltip>
      <BookCoverArtwork
        :src="ctx.coverSrc"
        :has-cover="ctx.hasCover"
        :title="ctx.coverPlaceholderTitle"
        :author-line="ctx.coverAuthors.join(', ') || null"
        :is-audio="ctx.isFaceAudio"
        :seed="ctx.coverSeed"
        :alt="ctx.book.title ?? ''"
        :frame-aspect-ratio="ctx.detailCoverAspectRatio"
        loading="eager"
        backdrop-class="blur-lg brightness-50"
        :spine="!ctx.isFaceAudio"
        :is-comic="ctx.isPrimaryComic"
        :authors="ctx.coverAuthors"
        :subtitle="ctx.book.subtitle"
        :series-name="ctx.book.seriesName"
        :series-index="ctx.book.seriesIndex"
        :genres="ctx.book.genres"
        @load="handleCoverLoad"
        @error="handleCoverError"
      />
    </BookCoverSurface>
  </div>
</template>
