<script setup lang="ts">
import DiscoverRow from '@/features/book/components/detail/DiscoverRow.vue'
import { useBookDetailsLayout } from '../context'

/** Fork. The By Author, Similar Books and series shelf under either layout. */
const ctx = useBookDetailsLayout()
const { handleLinkFromMenu, handleMakeMainEdition, handleRemoveEdition } = ctx

function setDiscoverRow(el: unknown) {
  ctx.discoverRow = (el as InstanceType<typeof DiscoverRow> | null) ?? null
}
</script>

<template>
  <div data-test="layout-shelf" class="min-w-0">
    <DiscoverRow
      :ref="setDiscoverRow"
      :book-id="ctx.book.id"
      :series-name="ctx.book.seriesName"
      :author-count="ctx.book.authors.length"
      :supports-discovery="ctx.supportsDiscovery"
      size="lg"
      flush
      :editions="ctx.editions"
      :can-add-edition="ctx.canLinkBook"
      :can-make-main-edition="ctx.canChangeMainEdition"
      :removable-edition-ids="ctx.removableEditionIds"
      :editions-pending="ctx.linkPending"
      @add-edition="handleLinkFromMenu"
      @make-main-edition="handleMakeMainEdition"
      @remove-edition="handleRemoveEdition"
    />
  </div>
</template>
