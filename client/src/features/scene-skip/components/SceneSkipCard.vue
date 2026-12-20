<script setup lang="ts">
import { computed } from 'vue'
import { Permission } from '@bookorbit/types'

import { usePermissions } from '@/features/auth/composables/usePermissions'
import SceneSkipCardBody from './SceneSkipCardBody.vue'

defineProps<{ bookId: number }>()

const { hasPermission } = usePermissions()
const allowed = computed(() => hasPermission(Permission.SceneSkipAccess))
</script>

<template>
  <SceneSkipCardBody v-if="allowed" :book-id="bookId" />
</template>
