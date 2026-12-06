import { reactive, ref, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import type { BookCard, BookMergedEvent } from '@bookorbit/types'
import { useBookLinkSync } from '@/features/book/composables/useBookLinkSync'
import { useBookMergeSync } from '@/features/book/composables/useBookMergeSync'
import { useBookNavigation } from '@/features/book/composables/useBookNavigation'
import { useBookTableShell } from '@/features/book/composables/useBookTableShell'
import { useBulkEditMetadata, type BulkEditFields } from '@/features/book/composables/useBulkEditMetadata'
import { useMoveToLibraryTarget } from '@/features/book/composables/useMoveToLibraryTarget'

/**
 * Fork: selecting several of an author's books and acting on them, with the same selection bar and
 * sheets as the library. `reload` re-reads the author and their books after a change that can take
 * a book off this page or change the author's counts, such as a delete, merge or author edit.
 */
export function useAuthorBookSelection(books: Ref<BookCard[]>, reload: () => void) {
  const router = useRouter()
  const { setBookContext } = useBookNavigation()
  const selectionMode = ref(false)

  const shell = useBookTableShell({
    books,
    selectionMode,
    onMoveToLibrary: (bookId) => moveTarget.openForBook(bookId),
  })
  const { selectedIds, selectedCount, deselectAll, exitSelectionMode, bulkEditOpen } = shell

  const moveTarget = useMoveToLibraryTarget({
    getSelectionPayload: () => ({ bookIds: [...selectedIds.value] }),
    selectedCount,
  })

  const { applyMerged } = useBookMergeSync({ books, deselect: deselectAll, refresh: reload })
  const { scheduleRefresh: scheduleLinkRefresh } = useBookLinkSync({ books, refresh: reload, affectsScope: () => true })

  const { submit: submitBulkEdit, submitting: bulkEditSubmitting, selectedCount: bulkEditCount } = useBulkEditMetadata(selectedIds, books)

  const metadataExportOpen = ref(false)

  async function handleDeleteSelected(includeOtherEditions = false) {
    const before = books.value.length
    await shell.handleDeleteSelected(includeOtherEditions)
    if (books.value.length !== before) reload()
  }

  function handleEditSelected() {
    const count = selectedIds.value.size
    if (count === 0) return
    if (count >= 2) {
      bulkEditOpen.value = true
      return
    }
    const ids = [...selectedIds.value]
    setBookContext(ids, ids.length)
    void router.push({ name: 'book-detail', params: { bookId: ids[0] }, query: { tab: 'edit' } })
    exitSelectionMode()
  }

  // An edit can take this author off a book, so the page is read again rather than patched.
  async function handleBulkEditConfirm(fields: BulkEditFields) {
    const result = await submitBulkEdit(fields)
    if (!result) return
    bulkEditOpen.value = false
    exitSelectionMode()
    reload()
  }

  function handleBooksMoved() {
    exitSelectionMode()
  }

  function handleBooksMerged(event: BookMergedEvent) {
    applyMerged(event)
    exitSelectionMode()
  }

  function handleBooksLinked() {
    exitSelectionMode()
    scheduleLinkRefresh()
  }

  function openMetadataExport() {
    metadataExportOpen.value = true
  }

  function setMetadataExportOpen(value: boolean) {
    metadataExportOpen.value = value
  }

  function openAddToCollection() {
    shell.addToCollectionOpen.value = true
  }

  function setAddToCollectionOpen(value: boolean) {
    shell.addToCollectionOpen.value = value
  }

  function setBulkEditOpen(value: boolean) {
    bulkEditOpen.value = value
  }

  function openSendBook() {
    shell.sendBookOpen.value = true
  }

  function setSendBookOpen(value: boolean) {
    shell.sendBookOpen.value = value
  }

  return reactive({
    ...shell,
    handleDeleteSelected,
    moveToLibraryOpen: moveTarget.open,
    movePayload: moveTarget.payload,
    moveCount: moveTarget.count,
    openMoveForSelection: moveTarget.openForSelection,
    setMoveOpen: moveTarget.setOpen,
    handleBooksMoved,
    handleBooksMerged,
    handleBooksLinked,
    metadataExportOpen,
    openMetadataExport,
    setMetadataExportOpen,
    bulkEditSubmitting,
    bulkEditCount,
    handleEditSelected,
    handleBulkEditConfirm,
    setBulkEditOpen,
    openAddToCollection,
    setAddToCollectionOpen,
    openSendBook,
    setSendBookOpen,
  })
}

export type AuthorBookSelection = ReturnType<typeof useAuthorBookSelection>
