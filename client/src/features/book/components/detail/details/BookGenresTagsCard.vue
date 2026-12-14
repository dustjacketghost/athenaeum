<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Pencil, Shapes, Tag } from '@lucide/vue'
import type { BookDetail } from '@bookorbit/types'
import { useAgeGroupDisplay } from '@/features/age-groups/composables/useAgeGroupDisplay'
import BookTaxonomyPill from './BookTaxonomyPill.vue'

/** Fork. The book page's labelled Genres & tags card: every genre with its icon, then the tags. */
const props = defineProps<{
  book: Pick<BookDetail, 'genres' | 'tags' | 'genreRefs' | 'tagRefs'>
  canEdit?: boolean
}>()

const emit = defineEmits<{ edit: [] }>()

const { t } = useI18n()
const { genreMode } = useAgeGroupDisplay()

const genreIds = computed(() => new Map((props.book.genreRefs ?? []).map((ref) => [ref.name, ref.id])))
const tagIds = computed(() => new Map((props.book.tagRefs ?? []).map((ref) => [ref.name, ref.id])))

function handleEdit() {
  emit('edit')
}
</script>

<template>
  <section
    v-if="book.genres.length || book.tags.length"
    class="rounded-xl border border-border bg-card px-4 py-3.5"
    data-test="genres-tags-card"
    :aria-label="t('book.detail.details.genresAndTags')"
  >
    <div class="flex items-center justify-between gap-3">
      <p class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t('book.detail.details.genresAndTags') }}</p>
      <button
        v-if="canEdit"
        type="button"
        class="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-test="genres-tags-edit"
        @click="handleEdit"
      >
        <Pencil class="size-3" aria-hidden="true" />
        {{ t('common.edit') }}
      </button>
    </div>

    <div class="mt-2.5 divide-y divide-border/60">
      <div v-if="book.genres.length" class="flex flex-col gap-2 pb-2.5 sm:flex-row sm:items-start sm:gap-4" data-test="genre-row">
        <p class="flex w-20 shrink-0 items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
          <Shapes class="size-3.5" aria-hidden="true" />
          {{ t('book.detail.details.genres') }}
        </p>
        <div class="flex min-w-0 flex-wrap gap-1.5">
          <BookTaxonomyPill
            v-for="(genre, index) in book.genres"
            :key="`${genre}-${index}`"
            data-test="visible-genre"
            kind="genre"
            :name="genre"
            :id="genreIds.get(genre)"
            :mode="genreMode"
            large
          />
        </div>
      </div>
      <div
        v-if="book.tags.length"
        class="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4"
        :class="{ 'pt-2.5': book.genres.length }"
        data-test="tag-row"
      >
        <p class="flex w-20 shrink-0 items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
          <Tag class="size-3.5" aria-hidden="true" />
          {{ t('book.detail.details.tags') }}
        </p>
        <div class="flex min-w-0 flex-wrap gap-1.5">
          <BookTaxonomyPill v-for="tag in book.tags" :key="tag" data-test="visible-tag" kind="tag" :name="tag" :id="tagIds.get(tag)" large />
        </div>
      </div>
    </div>
  </section>
</template>
