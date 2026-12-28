<script setup lang="ts">
import { computed } from 'vue'
import type { ReleaseFollowKind } from '@bookorbit/types'

import { useReleaseFollow } from '../composables/useReleaseFollow'
import FollowToggleButton from './FollowToggleButton.vue'

const props = defineProps<{
  kind: ReleaseFollowKind
  name: string
  authorId?: number
  seriesId?: number
}>()

const { allowed, following, loading, busy, toggle } = useReleaseFollow(
  props.kind,
  () => props.name,
  () => ({ authorId: props.authorId, seriesId: props.seriesId }),
)
const disabled = computed(() => loading.value || busy.value)

function handleToggle() {
  void toggle()
}
</script>

<template>
  <FollowToggleButton v-if="allowed" :kind="kind" :name="name" :following="following" :busy="busy" :disabled="disabled" @toggle="handleToggle" />
</template>
