<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Wrench } from '@lucide/vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useLinkedBookSites } from '../linked-books/composables/useLinkedBookSites'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { hasPermission, isSuperuser } = usePermissions()
const { sites: linkedBookSites } = useLinkedBookSites()

interface ToolSection {
  label: string
  routeName: string
}

const sections = computed<ToolSection[]>(() => {
  const result: ToolSection[] = []

  if (hasPermission('manage_libraries') && hasPermission('library_edit_metadata')) {
    result.push({ label: t('tools.header.nameCleanup'), routeName: 'tools-name-cleanup' })
  }

  if (hasPermission('manage_libraries')) {
    result.push({ label: t('tools.header.bulkRename'), routeName: 'tools-bulk-rename' })
  }

  if (hasPermission('library_delete_books') || hasPermission('library_merge_books')) {
    result.push({ label: t('tools.header.duplicateBooks'), routeName: 'tools-duplicate-books' })
  }

  if (hasPermission('library_delete_books')) {
    result.push({ label: t('tools.header.missingResources'), routeName: 'tools-missing-resources' })
  }

  if (hasPermission('library_edit_metadata')) {
    result.push({ label: t('tools.header.chapterHealth'), routeName: 'tools-chapter-health' })
    result.push({ label: t('tools.header.seriesCheck'), routeName: 'tools-series-check' })
  }

  if (hasPermission('manage_metadata_config')) {
    result.push({ label: t('tools.header.communityRatings'), routeName: 'tools-community-ratings' })
  }

  // Fork: StoryGraph links moved here from Settings.
  if (linkedBookSites.value.length > 0) {
    result.push({ label: t('tools.header.linkedBooks'), routeName: 'tools-linked-books' })
  }

  if (isSuperuser.value) {
    result.push({ label: t('tools.header.recycleBin'), routeName: 'tools-recycle-bin' })
  }

  return result
})

// Fork: the tab you are on can sit past the edge, so the row moves to show it.
const row = useTemplateRef('row')
function showCurrentTab() {
  const tab = row.value?.querySelector<HTMLElement>('[aria-current]')
  if (!row.value || !tab) return
  const edge = row.value.getBoundingClientRect()
  const spot = tab.getBoundingClientRect()
  if (spot.right > edge.right) row.value.scrollLeft += spot.right - edge.right + 16
  else if (spot.left < edge.left) row.value.scrollLeft += spot.left - edge.left - 16
}
onMounted(showCurrentTab)
watch([() => route.name, sections], showCurrentTab, { flush: 'post' })

function navigateToSection(section: ToolSection): void {
  router.push({ name: section.routeName })
}
</script>

<template>
  <div ref="row" class="flex items-stretch h-11 px-4 border-b overflow-x-auto shrink-0 scrollbar-none snap-x snap-mandatory md:snap-none">
    <!-- Without a global header the band names the page itself. -->
    <div class="flex shrink-0 items-center gap-2 border-e border-border/70 pe-4 me-2 my-3 max-sm:hidden">
      <Wrench :size="16" class="text-primary" aria-hidden="true" />
      <span class="text-sm font-semibold text-foreground">{{ t('components.sidebar.tools') }}</span>
    </div>
    <button
      v-for="section in sections"
      :key="section.routeName"
      class="px-3 h-full text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 snap-start"
      :class="route.name === section.routeName ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'"
      :aria-current="route.name === section.routeName ? 'page' : undefined"
      @click="navigateToSection(section)"
    >
      {{ section.label }}
    </button>
  </div>
</template>
