<script setup lang="ts">
import { computed } from 'vue'
import type { BookDetailsLayout } from '@bookorbit/types'
import BookDetailsCinematicLayout from './BookDetailsCinematicLayout.vue'
import BookDetailsOriginalEditLayout from './BookDetailsOriginalEditLayout.vue'
import BookDetailsSpreadLayout from './BookDetailsSpreadLayout.vue'
import { useBookDetailsLayout } from './context'
import { provideLayoutStorygraphRating } from './storygraph-rating'

/** Fork. Picks the Details layout chosen in Settings > Display > Layout. DetailsTab draws the original itself, except while editing. */
defineProps<{ layout: BookDetailsLayout }>()

const ctx = useBookDetailsLayout()

function handleStorygraphChanged() {
  ctx.handleStorygraphRatingChanged()
}

provideLayoutStorygraphRating(
  computed(() => ctx.book.id),
  handleStorygraphChanged,
)
</script>

<template>
  <BookDetailsCinematicLayout v-if="layout === 'cinematic'" />
  <BookDetailsOriginalEditLayout v-else-if="layout === 'original'" />
  <BookDetailsSpreadLayout v-else />
</template>
