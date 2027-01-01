<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loader2 } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import LinkedBooksSegments from '@/components/linked-books/LinkedBooksSegments.vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useLinkedBookSites, type LinkedBookSiteId } from '../composables/useLinkedBookSites'
import { LINKED_BOOK_LISTS } from '../lib/linked-book-lists'

const ROUTE_NAME = 'tools-linked-books'

const route = useRoute()
const router = useRouter()
const { hasPermission } = usePermissions()
const { sites, ready } = useLinkedBookSites()

const chosen = ref<string | null>(null)
watch(
  () => (route.name === ROUTE_NAME ? route.query.site : undefined),
  (site) => {
    if (typeof site === 'string') chosen.value = site
  },
  { immediate: true },
)

const current = computed(() => sites.value.find((site) => site.id === chosen.value) ?? sites.value[0] ?? null)
const several = computed(() => sites.value.length > 1)
const options = computed(() => sites.value.map(({ id, label }) => ({ value: id, label, count: LINKED_BOOK_LISTS[id].count.value })))

watch(
  sites,
  (next) => {
    if (next.length > 1) for (const site of next) void LINKED_BOOK_LISTS[site.id].loadCount()
  },
  { immediate: true },
)

const scroller = useTemplateRef('scroller')

// Scrolling the list into view would move the whole app along with it.
function handlePaged() {
  if (scroller.value) scroller.value.scrollTop = 0
}

function handleSite(site: LinkedBookSiteId) {
  chosen.value = site
  void router.replace({ name: ROUTE_NAME, query: { ...route.query, site } })
}
</script>

<template>
  <div ref="scroller" class="h-full overflow-y-auto">
    <div class="mx-auto max-w-4xl space-y-4">
      <template v-if="current">
        <LinkedBooksSegments v-if="several" label="Sites" :value="current.id" :options="options" @update:value="handleSite" />
        <KeepAlive>
          <component :is="LINKED_BOOK_LISTS[current.id].component" :key="current.id" :show-site="!several" @paged="handlePaged" />
        </KeepAlive>
      </template>
      <div v-else-if="!ready" class="flex justify-center py-8" role="status" aria-label="Loading">
        <Loader2 class="size-5 animate-spin text-muted-foreground" />
      </div>
      <div v-else class="flex flex-col items-center gap-3 py-8 text-sm text-muted-foreground">
        <p>No sites connected</p>
        <Button v-if="hasPermission(Permission.StorygraphSync)" size="sm" as-child>
          <RouterLink :to="{ name: 'settings-storygraph' }">Connect StoryGraph</RouterLink>
        </Button>
      </div>
    </div>
  </div>
</template>
