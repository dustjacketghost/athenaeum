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

<style>
/* The ombre and other styles swap the app's serif for its sans font; these layouts keep a true book serif. */
.bd-serif {
  font-family: 'Fraunces Variable', ui-serif, Georgia, serif;
}
</style>
