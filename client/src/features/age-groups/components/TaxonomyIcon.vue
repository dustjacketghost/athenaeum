<script setup lang="ts">
import { computed } from 'vue'
import { taxonomyIconBody } from '../lib/taxonomy-icons'

const props = withDefaults(defineProps<{ icon: string | null | undefined; size?: number }>(), { size: 14 })

const body = computed(() => taxonomyIconBody(props.icon))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- the drawing comes from the bundled icon file, never from a person -->
  <svg v-if="body" :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true" class="shrink-0" v-html="body" />
</template>
