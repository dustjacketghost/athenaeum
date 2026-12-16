<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleHelp, MoveRight, X } from '@lucide/vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { TaxonomyQuickDecision, TaxonomyTarget, TaxonomyWordStatus } from '../composables/useTaxonomyQuickDecide'
import TaxonomyDecideMenu from './TaxonomyDecideMenu.vue'

const props = defineProps<{
  item: string
  status: TaxonomyWordStatus
  targets: TaxonomyTarget[]
  busy?: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{ remove: []; decide: [word: string, decision: TaxonomyQuickDecision] }>()

const { t } = useI18n()
const open = ref(false)
const translationNote = computed(() => {
  if (props.status.state !== 'translated') return undefined
  const { action, targets } = props.status.translation
  const names = targets.join(' + ')
  if (action === 'drop') return t('taxonomyLists.quick.dropped', { word: props.item })
  if (action === 'pick') return t('taxonomyLists.quick.picked', { word: props.item, targets: targets.join(' / ') })
  return t('taxonomyLists.quick.translated', { word: props.item, targets: names })
})

function handleRemove() {
  emit('remove')
}

function choose(decision: TaxonomyQuickDecision) {
  emit('decide', props.item, decision)
  open.value = false
}
</script>

<template>
  <Popover v-if="status.state === 'unknown'" v-model:open="open">
    <span
      class="flex items-center gap-1 rounded-full border border-dashed border-amber-500/70 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-200"
      :class="open ? 'ring-2 ring-primary/60' : ''"
      data-testid="taxonomy-unknown-chip"
    >
      <PopoverTrigger as-child>
        <button
          type="button"
          class="flex items-center gap-1 disabled:pointer-events-none"
          :disabled="disabled"
          :title="t('taxonomyLists.quick.notOnListsChip', { word: item })"
        >
          <CircleHelp class="size-3 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          {{ item }}
        </button>
      </PopoverTrigger>
      <button
        type="button"
        class="text-amber-600/80 dark:text-amber-300/80 hover:text-foreground transition-colors disabled:pointer-events-none"
        :disabled="disabled"
        @click="handleRemove"
      >
        <X class="size-3" aria-hidden="true" />
        <span class="sr-only">{{ t('components.ui.chipInput.remove', { value: item }) }}</span>
      </button>
    </span>
    <PopoverContent align="start" class="w-72 p-1.5">
      <TaxonomyDecideMenu :item="item" :targets="targets" :busy="busy" @decide="choose" />
    </PopoverContent>
  </Popover>
  <span v-else class="flex items-center gap-1 bg-muted px-2 py-0.5 rounded-full text-xs" :title="translationNote">
    <MoveRight v-if="translationNote" class="size-3 text-muted-foreground" aria-hidden="true" />
    {{ item }}
    <button
      type="button"
      class="text-muted-foreground hover:text-foreground transition-colors disabled:pointer-events-none"
      :disabled="disabled"
      @click="handleRemove"
    >
      <X class="size-3" aria-hidden="true" />
      <span class="sr-only">{{ t('components.ui.chipInput.remove', { value: item }) }}</span>
    </button>
  </span>
</template>
