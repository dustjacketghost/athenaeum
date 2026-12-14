<script setup lang="ts">
import { computed } from 'vue'
import { Shapes } from '@lucide/vue'
import type { TaxonomyKind } from '@bookorbit/types'
import TaxonomyIcon from '@/features/age-groups/components/TaxonomyIcon.vue'
import type { AgeGroupBadgeMode } from '@/features/age-groups/composables/useAgeGroupDisplay'
import { genreIconFor } from '@/features/age-groups/lib/genre-icons'

/**
 * A genre or tag on the book page. It links to that name's page when the server sent its id; a
 * name without one, or a copy only used to measure the row, stays plain text.
 * Fork: a genre can wear its icon (`mode`), and the Genres & tags card shows larger pills with
 * tags unprefixed, since the card labels them.
 */
const props = withDefaults(
  defineProps<{
    kind: TaxonomyKind
    name: string
    id?: number | null
    mode?: AgeGroupBadgeMode
    large?: boolean
  }>(),
  { id: null, mode: 'text', large: false },
)

const emit = defineEmits<{ navigate: [] }>()

const to = computed(() => (props.id ? { name: props.kind === 'tag' ? 'tag-detail' : 'genre-detail', params: { id: props.id } } : null))
const label = computed(() => (props.kind === 'tag' && !props.large ? `#${props.name}` : props.name))
const chipClass = computed(() => [props.kind === 'tag' ? 'chip-tag border' : 'chip-genre', { 'is-large': props.large }])
const showIcon = computed(() => props.kind === 'genre' && props.mode !== 'text')
const showLabel = computed(() => !showIcon.value || props.mode === 'both')
const icon = computed(() => (showIcon.value ? genreIconFor(props.name) : null))
const iconSize = computed(() => (props.large ? 14 : 12))
const iconOnlyLabel = computed(() => (showLabel.value ? undefined : props.name))

function handleClick() {
  emit('navigate')
}
</script>

<template>
  <RouterLink
    v-if="to"
    :to="to"
    class="book-taxonomy-pill is-link"
    :class="chipClass"
    :aria-label="iconOnlyLabel"
    :title="iconOnlyLabel"
    @click="handleClick"
  >
    <template v-if="showIcon">
      <TaxonomyIcon v-if="icon" :icon="icon" :size="iconSize" />
      <Shapes v-else :size="iconSize" aria-hidden="true" class="shrink-0" />
    </template>
    <span v-if="showLabel">{{ label }}</span>
  </RouterLink>
  <span
    v-else
    class="book-taxonomy-pill"
    :class="chipClass"
    :role="iconOnlyLabel ? 'img' : undefined"
    :aria-label="iconOnlyLabel"
    :title="iconOnlyLabel"
  >
    <template v-if="showIcon">
      <TaxonomyIcon v-if="icon" :icon="icon" :size="iconSize" />
      <Shapes v-else :size="iconSize" aria-hidden="true" class="shrink-0" />
    </template>
    <span v-if="showLabel">{{ label }}</span>
  </span>
</template>

<style scoped>
.book-taxonomy-pill {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  border-radius: var(--radius-md);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}

.book-taxonomy-pill.is-large {
  flex-shrink: 1;
  max-width: 100%;
  padding: 3px 10px;
  font-size: 12px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.is-link {
  transition:
    background-color 0.12s,
    box-shadow 0.12s,
    border-color 0.12s;
}

/* Tint the chip's own fill toward its text colour rather than replacing it: colour themes fill chips
   with a bright colour and dark text, so a background built from the text colour alone hid the label. */
.is-link.chip-genre:hover {
  background-color: color-mix(in oklch, var(--chip-genre-bg), var(--chip-genre-fg) 16%);
  box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--chip-genre-fg) 45%, transparent);
}

.is-link.chip-tag:hover {
  background-color: color-mix(in oklch, var(--chip-tag-bg), var(--chip-tag-fg) 16%);
  border-color: color-mix(in oklch, var(--chip-tag-fg) 45%, transparent);
}

.is-link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.is-link:active {
  transform: translateY(0.5px);
}

@media (max-width: 767px) {
  .book-taxonomy-pill {
    min-height: 26px;
    padding-inline: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-link {
    transition: none;
  }
}
</style>
