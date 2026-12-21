<script setup lang="ts">
import { toRef } from 'vue'
import type { DashboardCardSize } from '@bookorbit/types'

import { provideWidgetSize } from '../composables/useWidgetSize'

/** Fork: draws the card inside at `size`. */
const props = defineProps<{ size: DashboardCardSize }>()
provideWidgetSize(toRef(props, 'size'))
</script>

<template>
  <slot />
</template>
