<script setup lang="ts">
import { computed } from 'vue'
import type { YearReviewBook } from '@bookorbit/types'

import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { bookCoverStyle } from '@/features/book/lib/book-cover'

const props = defineProps<{ book: YearReviewBook }>()

const showImage = computed(() => props.book.hasCover && props.book.bookId !== null)
const placeholderStyle = computed(() => bookCoverStyle(props.book.title ?? String(props.book.bookId ?? '')))
</script>

<template>
  <div class="aspect-[2/3] w-full overflow-hidden rounded-md bg-muted shadow-sm">
    <BookCoverImage v-if="showImage" :book-id="book.bookId!" :version="book.coverVersion" :alt="book.title ?? ''" class="size-full object-cover" />
    <div v-else class="flex size-full items-center justify-center p-2 text-center text-xs leading-tight font-medium" :style="placeholderStyle">
      {{ book.title }}
    </div>
  </div>
</template>
