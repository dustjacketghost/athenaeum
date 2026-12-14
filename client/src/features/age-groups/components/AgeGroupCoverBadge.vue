<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAgeGroupDisplay } from '../composables/useAgeGroupDisplay'
import { useAgeGroups } from '../composables/useAgeGroups'
import { taxonomyIconBody } from '../lib/taxonomy-icons'
import TaxonomyIcon from './TaxonomyIcon.vue'

const props = defineProps<{ ageGroupId: number }>()

const { coverMode } = useAgeGroupDisplay()
const { byId, ensureLoaded, tintOf } = useAgeGroups()
onMounted(ensureLoaded)

const group = computed(() => byId.value.get(props.ageGroupId) ?? null)
const showIcon = computed(() => coverMode.value !== 'text' && taxonomyIconBody(group.value?.icon) !== null)
const showName = computed(() => coverMode.value !== 'icon' || !showIcon.value)
</script>

<template>
  <span
    v-if="group && coverMode !== 'off'"
    :class="[`age-tint-${tintOf(group.id)}`, showName ? 'px-1.5 py-0.5' : 'p-1']"
    class="flex items-center gap-[3px] rounded-full text-[9px] leading-none font-bold whitespace-nowrap text-[var(--age-ink)] shadow-[0_1px_4px_rgb(0_0_0/0.45)]"
    :title="group.name"
    :aria-label="group.name"
    role="img"
    data-testid="card-age-group-badge"
  >
    <TaxonomyIcon v-if="showIcon" :icon="group.icon" :size="12" />
    <span v-if="showName" aria-hidden="true">{{ group.name }}</span>
  </span>
</template>
