<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Permission } from '@bookorbit/types'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import DiscoverHidden from '@/features/discover/components/page/DiscoverHidden.vue'
import ComingSoonSettings from './ComingSoonSettings.vue'
import FollowingSettings from './FollowingSettings.vue'
import RequestedBooks from './RequestedBooks.vue'

/** Fork: Discover's own settings: Coming soon, what it follows, and everything asked for or hidden. */
type Section = 'soon' | 'following' | 'hidden'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { hasPermission } = usePermissions()
const sections = computed<Section[]>(() => (hasPermission(Permission.NewReleasesAccess) ? ['soon', 'following', 'hidden'] : ['hidden']))
const canRequest = computed(() => hasPermission(Permission.BookRequestAccess))
const section = computed(() => sections.value.find((id) => id === route.query.section) ?? sections.value[0]!)

function pick(id: Section) {
  void router.replace({ name: 'discover', query: { tab: 'settings', section: id } })
}
</script>

<template>
  <div class="grid gap-6" :class="sections.length > 1 && 'md:grid-cols-[11rem_minmax(0,1fr)]'">
    <nav v-if="sections.length > 1" class="flex gap-1 md:flex-col" :aria-label="t('discoverHub.settings')">
      <button
        v-for="id in sections"
        :key="id"
        type="button"
        class="rounded-md px-3 py-2 text-start text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        :class="section === id ? 'bg-accent text-primary' : 'text-muted-foreground hover:text-foreground'"
        :aria-current="section === id"
        :data-testid="`discover-settings-${id}`"
        @click="pick(id)"
      >
        {{ t(`discoverHub.sections.${id}`) }}
      </button>
    </nav>
    <div class="max-w-3xl min-w-0">
      <ComingSoonSettings v-if="section === 'soon'" />
      <FollowingSettings v-else-if="section === 'following'" />
      <div v-else class="space-y-8">
        <RequestedBooks v-if="canRequest" />
        <DiscoverHidden />
      </div>
    </div>
  </div>
</template>
