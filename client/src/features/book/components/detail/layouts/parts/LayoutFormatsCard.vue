<script setup lang="ts">
import BookEditionsCard from '@/features/book/components/detail/details/BookEditionsCard.vue'
import BookMissingFormatRequest from '@/features/book-requests/components/BookMissingFormatRequest.vue'
import { useBookDetailsLayout } from '../context'

/** Fork. The formats card with each edition's progress, as on the original page. */
const ctx = useBookDetailsLayout()
const { handleEditionReset } = ctx
</script>

<template>
  <BookEditionsCard :book="ctx.book" :progress="ctx.editionProgress" :resetting-file-ids="ctx.resettingFileIds" @reset-progress="handleEditionReset">
    <template #missing>
      <BookMissingFormatRequest :book="ctx.book" />
    </template>
  </BookEditionsCard>
</template>
