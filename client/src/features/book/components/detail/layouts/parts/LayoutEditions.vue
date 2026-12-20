<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import EditionStrip from '@/features/book/components/link/EditionStrip.vue'
import { useBookDetailsLayout } from '../context'

/** Fork. Every edition of this book as pills, when there are two or more. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { handleShowAllEditions } = ctx
</script>

<template>
  <section v-if="ctx.editions.length > 1" :aria-label="t('book.detail.details.editions')" data-test="layout-editions">
    <EditionStrip :editions="ctx.editions" @show-all="handleShowAllEditions" />
  </section>
</template>
