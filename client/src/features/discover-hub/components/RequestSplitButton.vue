<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookPlus, ChevronDown, LoaderCircle } from '@lucide/vue'
import type { DiscoverSuggestion, NewReleaseRequestFormat } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useDiscoverRequest } from '../composables/useDiscoverRequest'
import { releaseOf } from '../lib/release-suggestion'

/** Fork: Request on a Discover card. One click takes the default formats; the menu names them. */
const props = defineProps<{
  item: DiscoverSuggestion
  /** A format already asked for, which leaves the other one to ask for. */
  asked?: NewReleaseRequestFormat
}>()
const emit = defineEmits<{ options: [] }>()
const { t } = useI18n()
const { sending, request } = useDiscoverRequest()
const busy = computed(() => sending.has(props.item.workKey))
const release = computed(() => releaseOf(props.item))
const variant = computed(() => (props.asked ? 'outline' : 'default'))
const other = computed<NewReleaseRequestFormat>(() => (props.asked === 'ebook' ? 'audiobook' : 'ebook'))
const label = computed(() => (props.asked ? t(`newReleases.request.default.${other.value}`) : t('bookRequests.search.request')))

function send() {
  void request(props.item, props.asked ? [other.value] : undefined)
}
function sendBoth() {
  void request(props.item, ['ebook', 'audiobook'])
}
function sendEbook() {
  void request(props.item, ['ebook'])
}
function sendAudiobook() {
  void request(props.item, ['audiobook'])
}
function openOptions() {
  emit('options')
}
</script>

<template>
  <div class="flex">
    <Button :variant="variant" class="h-11 min-w-0 flex-1 rounded-e-none text-[15px]" :disabled="busy" data-testid="discover-request" @click="send">
      <LoaderCircle v-if="busy" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
      <BookPlus v-else class="size-4" aria-hidden="true" />{{ label }}
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          :variant="variant"
          class="h-11 rounded-s-none px-3"
          :class="asked ? 'border-s-0' : 'border-s border-background/30'"
          :aria-label="t('newReleases.request.otherFormats', { title: item.title })"
          :disabled="busy"
          data-testid="discover-request-menu"
        >
          <ChevronDown class="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-52">
        <template v-if="!asked">
          <DropdownMenuItem data-testid="discover-request-both" @select="sendBoth">{{ t('newReleases.request.both') }}</DropdownMenuItem>
          <DropdownMenuItem data-testid="discover-request-ebook" @select="sendEbook">
            {{ t('newReleases.request.ebook') }}
            <span v-if="release && !release.ebookDate" class="ms-auto text-[10px] text-muted-foreground">{{ t('newReleases.request.noDate') }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="discover-request-audiobook" @select="sendAudiobook">
            {{ t('newReleases.request.audiobook') }}
            <span v-if="release && !release.audiobookDate" class="ms-auto text-[10px] text-muted-foreground">{{
              t('newReleases.request.noDate')
            }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </template>
        <DropdownMenuItem data-testid="discover-request-options" @select="openOptions">{{ t('discoverHub.moreOptions') }}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>
