<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Lock } from '@lucide/vue'
import { normalizeBookDetailTab, type BookDetailTab } from '@/features/book/lib/book-detail-tabs'
import { useDetailsEditingSwitch } from '@/features/book/components/detail/tabs/sheet/useEditOnDetailsPage'
import { usePublicDemo } from '@/composables/usePublicDemo'

const props = defineProps<{ bookId: number; canEditMetadata?: boolean; hasChapters?: boolean; chaptersProtected?: boolean; hasStory?: boolean }>()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
// Fork: the book spread and cinematic layouts edit through their Editing switch, so the Edit Metadata tab folds into Details.
const editOnDetailsPage = useDetailsEditingSwitch()
const { publicDemo } = usePublicDemo()

const activeTab = computed(() => {
  const requested = normalizeBookDetailTab(route.query.tab)
  if (requested === 'story' && !props.hasStory) return 'details'
  return requested === 'edit' && (!props.canEditMetadata || editOnDetailsPage.value) ? 'details' : requested
})

const tabs = computed<{ label: string; tab: BookDetailTab }[]>(() => {
  const result: { label: string; tab: BookDetailTab }[] = [{ label: t('book.detail.tabs.details'), tab: 'details' }]
  if (props.canEditMetadata && !editOnDetailsPage.value) {
    result.push({ label: t('book.detail.tabs.editMetadata'), tab: 'edit' })
  }
  if (!publicDemo.value) result.push({ label: t('book.detail.tabs.files'), tab: 'files' })
  if (props.hasChapters) result.push({ label: t('book.detail.tabs.chapters'), tab: 'chapters' })
  result.push({ label: t('book.detail.tabs.readingLog'), tab: 'reading-log' })
  result.push({ label: t('book.detail.tabs.highlights'), tab: 'highlights' })
  if (props.hasStory) result.push({ label: t('book.detail.tabs.story'), tab: 'story' })
  return result
})

function navigate(tab: BookDetailTab) {
  router.push({ name: 'book-detail', params: { bookId: props.bookId }, query: { tab } })
}
</script>

<template>
  <div class="flex items-stretch gap-0 overflow-x-auto scrollbar-none flex-1 min-w-0">
    <button
      v-for="tabItem in tabs"
      :key="tabItem.tab"
      class="px-3.5 sm:px-3 h-full text-[15px] sm:text-sm font-semibold sm:font-medium border-b-2 transition-colors whitespace-nowrap"
      :class="activeTab === tabItem.tab ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'"
      @click="navigate(tabItem.tab)"
    >
      {{ tabItem.label }}
      <span
        v-if="tabItem.tab === 'chapters' && chaptersProtected"
        data-testid="chapters-tab-lock"
        class="relative inline-block align-[-0.125em]"
        :title="t('book.detail.chapters.protectedHint')"
      >
        <Lock class="size-3.5" aria-hidden="true" />
        <span class="sr-only">{{ t('book.detail.chapters.protected') }}</span>
      </span>
    </button>
  </div>
</template>
