<script setup lang="ts">
import TaxonomyIcon from './TaxonomyIcon.vue'

/** Fork. The Age group filter's icon: a school backpack, standing for the whole field. */
withDefaults(defineProps<{ size?: number | string }>(), { size: 14 })
</script>

<template>
  <TaxonomyIcon icon="solar:backpack-linear" :size="Number(size)" />
</template>
