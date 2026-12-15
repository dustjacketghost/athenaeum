<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, ChevronRight, CircleHelp, Equal, MoveRight, Shapes, Tag, X } from '@lucide/vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { TaxonomyQuickDecision, TaxonomyTarget, TaxonomyWordStatus } from '../composables/useTaxonomyQuickDecide'
import TaxonomySameAsPicker from './TaxonomySameAsPicker.vue'

const MENU_ROW = 'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left hover:bg-muted disabled:opacity-50'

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
const step = ref<'menu' | 'same'>('menu')

watch(open, (isOpen) => {
  if (!isOpen) step.value = 'menu'
})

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

function handleGenre() {
  choose({ action: 'genre' })
}

function handleTag() {
  choose({ action: 'tag' })
}

function handleDrop() {
  choose({ action: 'drop' })
}

function handleSameStep() {
  step.value = 'same'
}

function handleMenuStep() {
  step.value = 'menu'
}

function handleSame(targets: string[]) {
  choose({ action: 'same', targets })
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
      <template v-if="step === 'menu'">
        <div class="px-2.5 pt-1.5 pb-2 border-b border-border mb-1">
          <div class="text-sm font-semibold break-words">&ldquo;{{ item }}&rdquo;</div>
          <div class="text-xs text-muted-foreground">{{ t('taxonomyLists.quick.notOnLists') }}</div>
        </div>
        <button type="button" :class="MENU_ROW" :disabled="busy" data-testid="taxonomy-add-genre" @click="handleGenre">
          <Shapes class="size-4 text-muted-foreground shrink-0" />
          <span class="flex-1">
            <span class="block">{{ t('taxonomyLists.quick.addGenre') }}</span>
            <span class="block text-xs text-muted-foreground">{{ t('taxonomyLists.quick.addGenreHint') }}</span>
          </span>
        </button>
        <button type="button" :class="MENU_ROW" :disabled="busy" data-testid="taxonomy-add-tag" @click="handleTag">
          <Tag class="size-4 text-muted-foreground shrink-0" />
          <span class="flex-1">
            <span class="block">{{ t('taxonomyLists.quick.addTag') }}</span>
            <span class="block text-xs text-muted-foreground">{{ t('taxonomyLists.quick.addTagHint') }}</span>
          </span>
        </button>
        <button type="button" :class="MENU_ROW" :disabled="busy" data-testid="taxonomy-same" @click="handleSameStep">
          <Equal class="size-4 text-muted-foreground shrink-0" />
          <span class="flex-1">
            <span class="block">{{ t('taxonomyLists.quick.same') }}</span>
            <span class="block text-xs text-muted-foreground">{{ t('taxonomyLists.quick.sameHint') }}</span>
          </span>
          <ChevronRight class="size-4 text-muted-foreground shrink-0" />
        </button>
        <button type="button" :class="MENU_ROW" :disabled="busy" data-testid="taxonomy-exclude" @click="handleDrop">
          <Ban class="size-4 text-muted-foreground shrink-0" />
          <span class="flex-1">
            <span class="block">{{ t('taxonomyLists.quick.exclude') }}</span>
            <span class="block text-xs text-muted-foreground">{{ t('taxonomyLists.quick.excludeHint') }}</span>
          </span>
        </button>
        <p class="mt-1 border-t border-border px-2.5 pt-2 pb-1 text-[11px] text-muted-foreground">{{ t('taxonomyLists.quick.savesNote') }}</p>
      </template>
      <TaxonomySameAsPicker v-else :word="item" :targets="targets" :busy="busy" @save="handleSame" @back="handleMenuStep" />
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
