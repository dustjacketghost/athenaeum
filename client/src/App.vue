<script setup lang="ts">
import { defineAsyncComponent, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useChangePasswordDialog } from '@/composables/useChangePasswordDialog'
import ChangePasswordDialog from '@/features/auth/ChangePasswordDialog.vue'
import WhatsNewDialog from '@/features/whats-new/WhatsNewDialog.vue'
import { useWhatsNew } from '@/features/whats-new/composables/useWhatsNew'
import { useAuth } from '@/features/auth/composables/useAuth'
import { syncRatingScale } from '@/features/book/composables/useRatingScale'
import { syncCardHoverStyle } from '@/features/book/composables/useCardHoverStyle'
import { useSessionBootstrap } from '@/features/auth/composables/useSessionBootstrap'
import ServerReconnectScreen from '@/features/auth/components/ServerReconnectScreen.vue'
import TtsMiniPlayer from '@/features/tts/components/TtsMiniPlayer.vue'
import MediaOverlayMiniPlayer from '@/features/reader/media-overlay/components/MediaOverlayMiniPlayer.vue'
import PlayerDock from '@/features/audio-player/components/PlayerDock.vue'
import { useDeviceAlertsSync } from '@/features/notification-channels/composables/useDeviceAlertsSync'
import { useNowPlayingSlot } from '@/features/audio-player/composables/useNowPlayingSlot'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { isPdfReader, resolveRouteViewKey } from '@/router/view-key'
import LegalNotices from '@/components/legal/LegalNotices.vue'
import StoryGuideBuildDialog from '@/features/story-guide/components/StoryGuideBuildDialog.vue'
import { useReadAloudMenuRequest } from '@/features/read-aloud/composables/useReadAloudMenuRequest'
import { useStoryGuideBuildRequest } from '@/features/story-guide/composables/useStoryGuideBuildRequest'
import { useUnavailableBooksRequest } from '@/features/notifications/composables/useUnavailableBooksRequest'
import { useSceneSkipBulkRequest } from '@/features/scene-skip/composables/useSceneSkipBulkRequest'

const ReadAloudMenuDialog = defineAsyncComponent(() => import('@/features/read-aloud/components/ReadAloudMenuDialog.vue'))
const UnavailableBooksDialog = defineAsyncComponent(() => import('@/features/notifications/components/UnavailableBooksDialog.vue'))
const SceneSkipBulkDialog = defineAsyncComponent(() => import('@/features/scene-skip/components/SceneSkipBulkDialog.vue'))

// Toasts sit at the bottom centre, above the players and the chapter save bar, which publish their measured heights.
const TOASTER_BOTTOM = 'max(16px, var(--tts-mini-player-clearance, 0px), var(--now-playing-clearance, 0px), var(--chapter-save-bar-clearance, 0px))'
const TOASTER_OFFSET = { bottom: TOASTER_BOTTOM }
const TOASTER_MOBILE_OFFSET = { bottom: TOASTER_BOTTOM, left: '16px', right: '16px' }
// Sonner lets a toast be swiped only towards its own edge by default, which at the bottom centre
// means down; sideways swipes are what people reach for, so they dismiss it too.
const TOASTER_SWIPE_DIRECTIONS = ['left', 'right', 'bottom'] as const

const { isOpen } = useChangePasswordDialog()
const { request: storyGuideBuildRequest, closeStoryGuideBuild } = useStoryGuideBuildRequest()

const { request: readAloudMenuRequest, closeReadAloudMenu } = useReadAloudMenuRequest()
const { request: sceneSkipBulkRequest, closeSceneSkipBulk } = useSceneSkipBulkRequest()

const { request: unavailableBooks, closeUnavailableBooks } = useUnavailableBooksRequest()

const route = useRoute()
const { user } = useAuth()
syncRatingScale()
syncCardHoverStyle()
const { unreachable: serverUnreachable } = useSessionBootstrap()
const { popupOpen, evaluate, syncPopup } = useWhatsNew()
useDeviceAlertsSync()
// The app shell hosts the players in its now-playing slot; pages without the shell get floating bars.
const { slotMounted, fullPlayerOpen } = useNowPlayingSlot()

watch(
  () => user.value,
  async (current) => {
    if (!current) {
      closeReadAloudMenu()
      closeSceneSkipBulk()
      closeUnavailableBooks()
      return
    }
    await evaluate()
    syncPopup(route.name as string | undefined)
  },
  { immediate: true },
)

watch(
  () => route.name,
  (name) => syncPopup(name as string | undefined),
)
</script>

<template>
  <TooltipProvider :delay-duration="0">
    <ServerReconnectScreen v-if="serverUnreachable" />
    <router-view v-slot="{ Component, route: activeRoute }">
      <!-- A leaving viewer releases its image tiles immediately, before a CSS fade could finish. -->
      <component v-if="isPdfReader(activeRoute)" :is="Component" :key="resolveRouteViewKey(activeRoute)" />
      <Transition v-else name="page" mode="out-in">
        <component :is="Component" :key="resolveRouteViewKey(activeRoute)" />
      </Transition>
    </router-view>
    <ChangePasswordDialog v-if="isOpen" />
    <WhatsNewDialog v-if="popupOpen" />
    <StoryGuideBuildDialog
      v-if="storyGuideBuildRequest"
      :key="storyGuideBuildRequest.bookId"
      :request="storyGuideBuildRequest"
      @close="closeStoryGuideBuild"
    />
    <ReadAloudMenuDialog v-if="readAloudMenuRequest" :key="readAloudMenuRequest.bookId" :request="readAloudMenuRequest" @close="closeReadAloudMenu" />
    <SceneSkipBulkDialog v-if="sceneSkipBulkRequest" :request="sceneSkipBulkRequest" @close="closeSceneSkipBulk" />
    <UnavailableBooksDialog v-if="unavailableBooks" :books="unavailableBooks" @close="closeUnavailableBooks" />
    <LegalNotices />
    <template v-if="!slotMounted && !fullPlayerOpen">
      <PlayerDock floating />
      <TtsMiniPlayer />
      <MediaOverlayMiniPlayer />
    </template>
    <Toaster
      position="bottom-center"
      :visible-toasts="5"
      :gap="8"
      :offset="TOASTER_OFFSET"
      :mobile-offset="TOASTER_MOBILE_OFFSET"
      :swipe-directions="[...TOASTER_SWIPE_DIRECTIONS]"
    />
  </TooltipProvider>
</template>
