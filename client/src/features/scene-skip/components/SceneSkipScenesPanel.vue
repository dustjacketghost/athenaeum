<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Check, RotateCw, ShieldAlert, X } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import ExplicitChip from '@/features/book/components/ExplicitChip.vue'
import { errorMessage } from '@/lib/api-json'
import ScenePassageList from './ScenePassageList.vue'
import { useSceneSkipScenes } from '../composables/useSceneSkipScenes'

/** Fork: a scan opened in Jobs > Scene skip, with the scenes it found and the book's explicit flag. */
const props = defineProps<{ bookId: number; fileId: number | null; canEdit: boolean }>()

const { t } = useI18n()
const scenes = useSceneSkipScenes(props.bookId, props.fileId)
const { passages, info, loading, failed, saving, needsReview } = scenes

const sourceLabel = computed(() => {
  const current = info.value
  if (!current?.explicit) return null
  if (current.source === 'scene_skip') return t('sceneSkip.jobs.scenes.bySceneSkip')
  if (current.source === 'romance_io') return t('sceneSkip.jobs.scenes.byRomanceIo')
  if (current.source === 'file') return t('sceneSkip.jobs.scenes.byFile')
  return t('sceneSkip.jobs.scenes.byHand')
})

const list = computed(() => passages.value?.passages ?? [])

async function save(explicit: boolean) {
  try {
    await scenes.setExplicit(explicit)
  } catch (reason) {
    toast.error(errorMessage(reason, 'sceneSkip.errors.explicit'))
  }
}

function handleKeep() {
  void save(true)
}

function handleRemove() {
  void save(false)
}

function handleMark() {
  void save(true)
}

function handleRetry() {
  void scenes.load()
}

onMounted(() => void scenes.load())
</script>

<template>
  <div class="flex flex-col gap-2 px-4 py-3" data-testid="scene-skip-scenes">
    <div v-if="loading" class="flex flex-col gap-2" role="status" :aria-label="t('sceneSkip.jobs.scenes.loading')">
      <Skeleton class="h-5 w-40" />
      <Skeleton class="h-3.5 w-3/4" />
      <Skeleton class="h-3.5 w-2/3" />
    </div>

    <p v-else-if="failed" class="flex flex-wrap items-center gap-2 text-sm text-foreground" role="alert">
      {{ t('sceneSkip.jobs.scenes.loadFailed') }}
      <Button size="sm" variant="outline" @click="handleRetry">
        <RotateCw class="size-3.5" aria-hidden="true" />
        {{ t('common.retry') }}
      </Button>
    </p>

    <template v-else>
      <div class="flex flex-wrap items-center gap-2" data-testid="scene-skip-explicit">
        <template v-if="info?.explicit">
          <ExplicitChip />
          <span class="text-xs text-muted-foreground">{{ sourceLabel }}</span>
        </template>
        <span v-else class="text-xs text-muted-foreground">{{ t('sceneSkip.jobs.scenes.notExplicit') }}</span>

        <div v-if="canEdit" class="ms-auto flex flex-wrap gap-2">
          <Button v-if="needsReview" size="sm" variant="outline" :disabled="saving" data-testid="scene-skip-keep" @click="handleKeep">
            <Check class="size-3.5" aria-hidden="true" />
            {{ t('sceneSkip.jobs.scenes.keep') }}
          </Button>
          <Button v-if="info?.explicit" size="sm" variant="outline" :disabled="saving" data-testid="scene-skip-remove" @click="handleRemove">
            <X class="size-3.5" aria-hidden="true" />
            {{ t('sceneSkip.jobs.scenes.remove') }}
          </Button>
          <Button v-else size="sm" variant="outline" :disabled="saving" data-testid="scene-skip-mark" @click="handleMark">
            <ShieldAlert class="size-3.5" aria-hidden="true" />
            {{ t('sceneSkip.jobs.scenes.mark') }}
          </Button>
        </div>
      </div>

      <ScenePassageList v-if="list.length > 0" :book-id="bookId" :file-id="passages?.fileId ?? null" :passages="list" />
      <p v-else class="text-xs text-muted-foreground">{{ t('sceneSkip.jobs.scenes.none') }}</p>
    </template>
  </div>
</template>
