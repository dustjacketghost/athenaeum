<script setup lang="ts">
import BookReadingActivityCard from '@/features/book/components/detail/details/BookReadingActivityCard.vue'
import { useBookDetailsLayout } from '../context'

/** Fork. The Your reading card, as on the original page. */
const ctx = useBookDetailsLayout()
const { saveReadingDates } = ctx
</script>

<template>
  <BookReadingActivityCard
    :book-id="ctx.book.id"
    :stats="ctx.readingStats"
    :loading="ctx.readingLogLoading"
    :status="ctx.localReadStatus"
    :dates="ctx.savedReadingDates"
    :max-date="ctx.todayDateInput"
    :save-dates="saveReadingDates"
  />
</template>
