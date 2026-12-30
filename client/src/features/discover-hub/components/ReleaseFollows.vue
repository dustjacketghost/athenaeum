<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Library, UserRound } from '@lucide/vue'
import type { NewReleaseItem, NewReleaseMatchedFollow } from '@bookorbit/types'
import { Button } from '@/components/ui/button'

/** Fork: what a Coming soon book is listed for, with a way to stop following it. */
defineProps<{ release: NewReleaseItem }>()
const emit = defineEmits<{ unfollow: [follow: NewReleaseMatchedFollow] }>()
const { t } = useI18n()

function unfollow(follow: NewReleaseMatchedFollow) {
  emit('unfollow', follow)
}
function unfollowLabel({ kind, name }: NewReleaseMatchedFollow) {
  return t(kind === 'author' ? 'newReleases.item.unfollowAuthorNamed' : 'newReleases.item.unfollowSeriesNamed', { name })
}
</script>

<template>
  <ul class="flex flex-col gap-2" :aria-label="t('discover.why')">
    <li
      v-for="follow in release.matchedFollows"
      :key="follow.id"
      class="flex items-center gap-2 rounded-3xl bg-card py-1.5 ps-3 pe-1.5 text-[13px] text-muted-foreground"
      data-testid="release-follow"
    >
      <UserRound v-if="follow.kind === 'author'" class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <Library v-else class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <i18n-t keypath="discoverHub.youFollow" tag="span" scope="global" class="min-w-0 flex-1 py-1">
        <template #name>
          <span class="font-medium text-foreground">{{ follow.name }}</span>
        </template>
      </i18n-t>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 shrink-0 rounded-full px-2.5 text-xs text-foreground hover:text-primary"
        :aria-label="unfollowLabel(follow)"
        @click="unfollow(follow)"
        >{{ t('newReleases.following.unfollow') }}</Button
      >
    </li>
  </ul>
</template>
