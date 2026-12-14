<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { AgeGroupBadgeMode } from '../composables/useAgeGroupDisplay'
import { useAgeGroups } from '../composables/useAgeGroups'
import { taxonomyIconBody } from '../lib/taxonomy-icons'
import TaxonomyIcon from './TaxonomyIcon.vue'

const props = withDefaults(defineProps<{ ageGroupId: number; mode?: AgeGroupBadgeMode; size?: 'md' | 'sm'; tooltip?: boolean }>(), {
  mode: 'both',
  size: 'md',
  tooltip: true,
})

const { byId, ensureLoaded, tintOf } = useAgeGroups()
onMounted(ensureLoaded)

const group = computed(() => byId.value.get(props.ageGroupId) ?? null)
const showIcon = computed(() => props.mode !== 'text' && taxonomyIconBody(group.value?.icon) !== null)
const showName = computed(() => props.mode !== 'icon' || !showIcon.value)
const label = computed(() => (group.value?.ages ? `${group.value.name}: ${group.value.ages}` : (group.value?.name ?? '')))
</script>

<template>
  <Tooltip v-if="group" :disabled="!tooltip">
    <TooltipTrigger as-child>
      <span
        :class="[
          `age-tint-${tintOf(group.id)}`,
          size === 'md' ? 'gap-1.5 px-2.5 py-1 text-xs' : 'gap-1 px-2 py-0.5 text-[11px]',
          !showName ? 'px-1.5!' : '',
        ]"
        class="inline-flex items-center rounded-md font-semibold whitespace-nowrap text-[var(--age-ink)] shadow-sm"
        :aria-label="label"
        :tabindex="tooltip ? 0 : undefined"
        data-testid="age-group-badge"
      >
        <TaxonomyIcon v-if="showIcon" :icon="group.icon" :size="size === 'md' ? 15 : 13" />
        <span v-if="showName">{{ group.name }}</span>
      </span>
    </TooltipTrigger>
    <TooltipContent>
      <p class="font-semibold">{{ group.name }}</p>
      <p v-if="group.ages" class="text-xs opacity-80">{{ group.ages }}</p>
    </TooltipContent>
  </Tooltip>
</template>
