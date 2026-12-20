<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Pencil } from '@lucide/vue'
import TaxonomyIcon from '@/features/age-groups/components/TaxonomyIcon.vue'
import { useAgeGroupDisplay } from '@/features/age-groups/composables/useAgeGroupDisplay'
import { genreIconFor } from '@/features/age-groups/lib/genre-icons'
import { useBookDetailsLayout } from '../context'

/** How many genres and tags show before the rest fold behind "+N more". */
const FOLDED_COUNT = 6

type Word = { key: string; kind: 'genre' | 'tag'; name: string; id: number | null }

/** Fork. Genres then tags as one serif line under the byline; long lists fold and open in place. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { genreMode } = useAgeGroupDisplay()
const { handleEditGenresAndTags } = ctx

const expanded = ref(false)
watch(
  () => ctx.book.id,
  () => {
    expanded.value = false
  },
)

const words = computed<Word[]>(() => {
  const genreIds = new Map((ctx.book.genreRefs ?? []).map((ref) => [ref.name, ref.id]))
  const tagIds = new Map((ctx.book.tagRefs ?? []).map((ref) => [ref.name, ref.id]))
  return [
    ...ctx.book.genres.map((name, index) => ({ key: `g-${index}-${name}`, kind: 'genre' as const, name, id: genreIds.get(name) ?? null })),
    ...ctx.book.tags.map((name, index) => ({ key: `t-${index}-${name}`, kind: 'tag' as const, name, id: tagIds.get(name) ?? null })),
  ]
})
const hiddenCount = computed(() => Math.max(0, words.value.length - FOLDED_COUNT))
const shownWords = computed(() => (expanded.value ? words.value : words.value.slice(0, FOLDED_COUNT)))

function wordLocation(word: Word) {
  return word.id ? { name: word.kind === 'tag' ? 'tag-detail' : 'genre-detail', params: { id: word.id } } : null
}

function wordIcon(word: Word) {
  return word.kind === 'genre' && genreMode.value !== 'text' ? genreIconFor(word.name) : null
}

function toggleExpanded() {
  expanded.value = !expanded.value
}
</script>

<template>
  <div v-if="words.length || ctx.canEditOwnEdition" class="flex items-start gap-3" data-test="layout-taxonomy">
    <p class="min-w-0 flex-1 bd-serif text-[1.0625rem] leading-relaxed text-foreground">
      <template v-for="(word, index) in shownWords" :key="word.key">
        <span v-if="index > 0" class="mx-1 text-muted-foreground" aria-hidden="true">·</span>
        <component
          :is="wordLocation(word) ? RouterLink : 'span'"
          :to="wordLocation(word) ?? undefined"
          class="inline-flex items-baseline gap-1 underline-offset-4"
          :class="[word.kind === 'genre' ? 'text-primary' : '', wordLocation(word) ? 'hover:underline' : '']"
          :data-test="word.kind === 'genre' ? 'layout-genre' : 'layout-tag'"
        >
          <TaxonomyIcon v-if="wordIcon(word)" :icon="wordIcon(word)" :size="14" class="self-center" />{{ word.name }}
        </component>
      </template>
      <button
        v-if="hiddenCount > 0"
        type="button"
        class="ms-2 font-sans text-xs font-medium text-primary hover:underline"
        :aria-expanded="expanded"
        data-test="layout-taxonomy-toggle"
        @click="toggleExpanded"
      >
        {{ expanded ? t('book.detail.layouts.fewerTags') : t('book.detail.details.moreCount', { count: hiddenCount }) }}
      </button>
    </p>
    <button
      v-if="ctx.canEditOwnEdition"
      type="button"
      class="mt-1 inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      :aria-label="t('book.detail.details.genresAndTags')"
      :title="t('book.detail.details.genresAndTags')"
      @click="handleEditGenresAndTags"
    >
      <Pencil class="size-3" aria-hidden="true" />
      {{ t('common.edit') }}
    </button>
  </div>
</template>
