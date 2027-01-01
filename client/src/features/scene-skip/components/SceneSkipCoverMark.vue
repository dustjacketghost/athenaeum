<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ShieldAlert, ShieldCheck } from '@lucide/vue'
import type { SceneSkipResult } from '@bookorbit/types'

/** Fork: what the scene skip scan of a book found, on its cover. */
const props = defineProps<{ result: SceneSkipResult }>()

const { t } = useI18n()

const label = computed(() => (props.result === 'found' ? t('sceneSkip.cover.found') : t('sceneSkip.cover.none')))
</script>

<template>
  <div
    class="flex items-center justify-center rounded-full bg-black/60 p-1 text-white"
    role="img"
    :aria-label="label"
    data-testid="card-scene-skip"
    :data-result="result"
  >
    <ShieldAlert v-if="result === 'found'" :size="12" aria-hidden="true" />
    <ShieldCheck v-else :size="12" aria-hidden="true" />
  </div>
</template>
