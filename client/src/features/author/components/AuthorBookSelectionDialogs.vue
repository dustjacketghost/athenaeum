<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import SelectionActionBar from '@/components/SelectionActionBar.vue'
import BulkEditMetadataDialog from '@/features/book/components/BulkEditMetadataDialog.vue'
import MetadataExportDialog from '@/features/book/components/MetadataExportDialog.vue'
import MoveToLibrarySheet from '@/features/book/components/MoveToLibrarySheet.vue'
import AddToCollectionSheet from '@/features/collection/components/AddToCollectionSheet.vue'
import SendBookDialog from '@/features/email/components/SendBookDialog.vue'
import type { AuthorBookSelection } from '../composables/useAuthorBookSelection'

const MergeBooksSheet = defineAsyncComponent(() => import('@/features/book/components/merge/MergeBooksSheet.vue'))
const LinkBooksSheet = defineAsyncComponent(() => import('@/features/book/components/link/LinkBooksSheet.vue'))

/** Fork: the library's selection bar and the sheets it opens, for the books on an author page. */
defineProps<{
  selection: AuthorBookSelection
  totalCount: number
}>()
</script>

<template>
  <SelectionActionBar
    :read-only-selection="selection.readOnlySelection"
    :metadata-editable="selection.canEditSelectionMetadata"
    :can-delete="selection.canDeleteSelection"
    :visible="selection.selectionMode"
    :count="selection.selectedCount"
    :in-flight="selection.inFlight"
    :merge="selection.mergeSelection"
    :link="selection.linkSelection"
    :linked-selected="selection.selectionHasLinked"
    :other-editions="selection.selectionOtherEditions"
    @send="selection.openSendBook"
    @download="selection.handleDownloadFiles"
    @export-metadata="selection.openMetadataExport"
    @add-to-collection="selection.openAddToCollection"
    @edit="selection.handleEditSelected"
    @edit-individually="selection.handleEditIndividually"
    @refresh-metadata="selection.handleBulkRefreshMetadata"
    @re-extract-cover="selection.handleBulkReExtractCover"
    @embed-audio-cover="selection.handleBulkEmbedAudioCover"
    @set-status="selection.handleBulkSetStatus"
    @set-rating="selection.handleBulkSetRating"
    @set-field="selection.handleBulkSetField"
    @lock-metadata="selection.handleBulkSetMetadataLock"
    @set-explicit="selection.handleBulkSetExplicit"
    @scan-scenes="selection.handleBulkScanScenes"
    @set-age-group="selection.handleBulkSetAgeGroup"
    @delete="selection.handleDeleteSelected"
    @move-to-library="selection.openMoveForSelection"
    @merge="selection.openMergeForSelection"
    @link="selection.openLinkForSelection"
    @exit="selection.exitSelectionMode"
    @cancel-in-flight="selection.cancelInFlight"
    @hide-in-flight="selection.hideInFlight"
  />

  <MetadataExportDialog
    :open="selection.metadataExportOpen"
    view-type="library"
    :selected-book-ids="[...selection.selectedIds]"
    :selected-count="selection.selectedCount"
    :total-count="totalCount"
    default-scope="selected"
    @update:open="selection.setMetadataExportOpen"
  />

  <AddToCollectionSheet
    :open="selection.addToCollectionOpen"
    :selection-payload="{ bookIds: [...selection.selectedIds] }"
    :selected-count="selection.selectedCount"
    @update:open="selection.setAddToCollectionOpen"
    @done="selection.exitSelectionMode"
  />

  <MoveToLibrarySheet
    :open="selection.moveToLibraryOpen"
    :selection-payload="selection.movePayload"
    :selected-count="selection.moveCount"
    @update:open="selection.setMoveOpen"
    @moved="selection.handleBooksMoved"
  />

  <BulkEditMetadataDialog
    :open="selection.bulkEditOpen"
    :book-count="selection.bulkEditCount"
    :submitting="selection.bulkEditSubmitting"
    @update:open="selection.setBulkEditOpen"
    @confirm="selection.handleBulkEditConfirm"
  />

  <SendBookDialog
    :open="selection.sendBookOpen"
    :selection-payload="{ bookIds: [...selection.selectedIds] }"
    :selected-count="selection.selectedCount"
    @update:open="selection.setSendBookOpen"
    @sent="selection.exitSelectionMode"
  />

  <LinkBooksSheet
    v-if="selection.linkBookIds.length > 0"
    :open="selection.linkOpen"
    :book-ids="selection.linkBookIds"
    :books="selection.linkBooks"
    :seed-books="selection.linkSeedBooks"
    @update:open="selection.setLinkOpen"
    @linked="selection.handleBooksLinked"
  />

  <MergeBooksSheet
    v-if="selection.mergeBookIds.length > 0"
    :open="selection.mergeOpen"
    :book-ids="selection.mergeBookIds"
    @update:open="selection.setMergeOpen"
    @link-instead="selection.switchMergeToLink"
    @merged="selection.handleBooksMerged"
  />
</template>
