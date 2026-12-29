<script setup lang="ts">
import type { BookDetailsLayout } from '@bookorbit/types'
import BookDetailsCinematicLayout from './BookDetailsCinematicLayout.vue'
import BookDetailsOriginalEditLayout from './BookDetailsOriginalEditLayout.vue'
import BookDetailsSpreadLayout from './BookDetailsSpreadLayout.vue'

/** Fork. Picks the Details layout chosen in Settings > Display > Layout. DetailsTab draws the original itself, except while editing. */
defineProps<{ layout: BookDetailsLayout }>()
</script>

<template>
  <BookDetailsCinematicLayout v-if="layout === 'cinematic'" />
  <BookDetailsOriginalEditLayout v-else-if="layout === 'original'" />
  <BookDetailsSpreadLayout v-else />
</template>
