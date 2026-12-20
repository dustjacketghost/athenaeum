<script setup lang="ts">
import type { BookDetailsLayout } from '@bookorbit/types'
import BookDetailsCinematicLayout from './BookDetailsCinematicLayout.vue'
import BookDetailsSpreadLayout from './BookDetailsSpreadLayout.vue'

/** Fork. Picks the Details layout chosen in Settings > Display > Layout; DetailsTab draws the original itself. */
defineProps<{ layout: BookDetailsLayout }>()
</script>

<template>
  <BookDetailsCinematicLayout v-if="layout === 'cinematic'" />
  <BookDetailsSpreadLayout v-else />
</template>
