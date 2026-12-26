<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useBookMetadataFetchStatus } from '../composables/useBookMetadataFetchStatus'
import type { FetchRun } from '../composables/useFetchRunPill'
import { useAuthorEnrichmentStatus } from '@/features/settings/composables/useAuthorEnrichmentStatus'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import FetchRunPill from './FetchRunPill.vue'
import BookMetadataFetchReportModal from './BookMetadataFetchReportModal.vue'
import AuthorEnrichmentReportModal from './AuthorEnrichmentReportModal.vue'

defineProps<{
  /** Set where the page already shows the book queue, so the pill does not repeat it over the page's own controls. */
  hideBookCard?: boolean
}>()

const { status: bookStatus, subscribe: subscribeBooks } = useBookMetadataFetchStatus()
const { status: authorStatus, subscribe: subscribeAuthors } = useAuthorEnrichmentStatus()
const { hasPermission, isSuperuser } = usePermissions()

const canView = computed(() => isSuperuser.value || hasPermission('manage_metadata_config'))

const bookRun = computed<FetchRun>(() => ({ ...bookStatus.value, waiting: 0, sessionFailed: bookStatus.value.failed }))
const authorRun = computed<FetchRun>(() => ({ ...authorStatus.value, waiting: authorStatus.value.rateLimited }))

const showBookReport = ref(false)
const showAuthorReport = ref(false)

function handleOpenBookReport() {
  showBookReport.value = true
}

function handleCloseBookReport() {
  showBookReport.value = false
}

function handleOpenAuthorReport() {
  showAuthorReport.value = true
}

function handleCloseAuthorReport() {
  showAuthorReport.value = false
}

onMounted(() => {
  if (canView.value) {
    subscribeBooks()
    subscribeAuthors()
  }
})
</script>

<template>
  <div
    v-if="canView"
    class="pointer-events-none fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] end-3 z-50 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2 *:pointer-events-auto sm:bottom-6 sm:end-6"
  >
    <FetchRunPill kind="books" :run="bookRun" :suppressed="hideBookCard" @open-report="handleOpenBookReport" />
    <FetchRunPill kind="authors" :run="authorRun" @open-report="handleOpenAuthorReport" />
  </div>
  <BookMetadataFetchReportModal v-if="showBookReport" @close="handleCloseBookReport" />
  <AuthorEnrichmentReportModal v-if="showAuthorReport" @close="handleCloseAuthorReport" />
</template>
