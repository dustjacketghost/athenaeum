<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink } from '@lucide/vue'
import type { NewReleaseItem } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { useProviderLinkSettings } from '@/features/book/composables/useProviderLinkSettings'
import { releaseSiteLinks } from '../lib/release-suggestion'

/** Fork: the sites a release was found on. */
const props = defineProps<{ release: NewReleaseItem }>()
const { t } = useI18n()
const { settings, loadSettings } = useProviderLinkSettings()
void loadSettings()
const links = computed(() => releaseSiteLinks(props.release, settings.value))
</script>

<template>
  <div v-if="links.length" class="flex flex-wrap gap-2">
    <Button v-for="link in links" :key="link.key" variant="outline" size="sm" as-child>
      <a :href="link.url" target="_blank" rel="noopener noreferrer" :aria-label="t('discover.viewOn', { source: link.label })"
        ><img v-if="link.iconUrl" :src="link.iconUrl" class="size-4" alt="" />{{ link.label
        }}<ExternalLink class="size-3.5 text-muted-foreground" aria-hidden="true"
      /></a>
    </Button>
  </div>
</template>
