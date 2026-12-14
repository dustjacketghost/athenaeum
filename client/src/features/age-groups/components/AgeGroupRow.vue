<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDown, ArrowUp, Trash } from '@lucide/vue'
import type { AgeGroup } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { TAXONOMY_ICON_IDS } from '../lib/taxonomy-icons'
import AgeGroupBadge from './AgeGroupBadge.vue'
import TaxonomyIcon from './TaxonomyIcon.vue'

const props = defineProps<{ group: AgeGroup; first: boolean; last: boolean; busy: boolean }>()
const emit = defineEmits<{
  save: [changes: { name: string; ages: string | null; icon: string | null }]
  move: [step: -1 | 1]
  remove: []
}>()

const { t } = useI18n()
const name = ref(props.group.name)
const ages = ref(props.group.ages ?? '')
const icon = ref(props.group.icon ?? '')

// A refreshed list (after a move or an add) keeps whatever is being typed in this row.
watch(
  () => props.group,
  (group, previous) => {
    if (name.value.trim() === previous.name) name.value = group.name
    if (ages.value.trim() === (previous.ages ?? '')) ages.value = group.ages ?? ''
    if (icon.value === (previous.icon ?? '')) icon.value = group.icon ?? ''
  },
)

const dirty = computed(
  () => name.value.trim() !== props.group.name || ages.value.trim() !== (props.group.ages ?? '') || (icon.value || null) !== props.group.icon,
)

function handleSave() {
  if (!name.value.trim()) return
  emit('save', { name: name.value.trim(), ages: ages.value.trim() || null, icon: icon.value || null })
}

function handleUp() {
  emit('move', -1)
}

function handleDown() {
  emit('move', 1)
}

function handleRemove() {
  emit('remove')
}
</script>

<template>
  <div class="grid items-center gap-2 bg-card px-4 py-3 md:grid-cols-[9rem_1fr_1fr_9rem_auto] md:px-5" data-testid="age-group-row">
    <AgeGroupBadge :age-group-id="group.id" />
    <label class="space-y-1">
      <span class="sr-only">{{ t('ageGroups.settings.name') }}</span>
      <input
        v-model="name"
        maxlength="64"
        class="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
        :placeholder="t('ageGroups.settings.name')"
      />
    </label>
    <label class="space-y-1">
      <span class="sr-only">{{ t('ageGroups.settings.ages') }}</span>
      <input
        v-model="ages"
        maxlength="120"
        class="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
        :placeholder="t('ageGroups.settings.agesPlaceholder')"
      />
    </label>
    <label class="flex items-center gap-2">
      <TaxonomyIcon :icon="icon || null" :size="16" />
      <span class="sr-only">{{ t('ageGroups.settings.icon') }}</span>
      <select v-model="icon" class="h-8 w-full rounded-md border border-input bg-background px-1 text-xs">
        <option value="">{{ t('ageGroups.settings.noIcon') }}</option>
        <option v-for="id in TAXONOMY_ICON_IDS" :key="id" :value="id">{{ id }}</option>
      </select>
    </label>
    <div class="flex items-center justify-end gap-1">
      <span class="me-2 text-xs text-muted-foreground tabular-nums">{{
        t('ageGroups.settings.books', { count: group.bookCount ?? 0, shown: formatNumber(group.bookCount ?? 0) })
      }}</span>
      <button
        v-if="dirty"
        type="button"
        class="rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground"
        :disabled="busy"
        @click="handleSave"
      >
        {{ t('common.save') }}
      </button>
      <button
        type="button"
        class="rounded-md p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
        :disabled="first || busy"
        :aria-label="t('ageGroups.settings.moveUp')"
        @click="handleUp"
      >
        <ArrowUp :size="14" />
      </button>
      <button
        type="button"
        class="rounded-md p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
        :disabled="last || busy"
        :aria-label="t('ageGroups.settings.moveDown')"
        @click="handleDown"
      >
        <ArrowDown :size="14" />
      </button>
      <button
        type="button"
        class="rounded-md p-1 text-muted-foreground hover:text-destructive"
        :disabled="busy"
        :aria-label="t('ageGroups.settings.delete')"
        @click="handleRemove"
      >
        <Trash :size="14" />
      </button>
    </div>
  </div>
</template>
