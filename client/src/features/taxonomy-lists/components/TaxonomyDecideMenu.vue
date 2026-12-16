<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, ChevronRight, Equal, Shapes, Tag } from '@lucide/vue'
import type { TaxonomyQuickDecision, TaxonomyTarget } from '../composables/useTaxonomyQuickDecide'
import TaxonomySameAsPicker from './TaxonomySameAsPicker.vue'

const MENU_ROW = 'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left hover:bg-muted disabled:opacity-50'

/** Fork. The choices for a word that is not on the approved lists, shown inside a popover. */
defineProps<{
  item: string
  targets: TaxonomyTarget[]
  busy?: boolean
}>()

const emit = defineEmits<{ decide: [decision: TaxonomyQuickDecision] }>()

const { t } = useI18n()
const step = ref<'menu' | 'same'>('menu')

function handleGenre() {
  emit('decide', { action: 'genre' })
}

function handleTag() {
  emit('decide', { action: 'tag' })
}

function handleDrop() {
  emit('decide', { action: 'drop' })
}

function handleSameStep() {
  step.value = 'same'
}

function handleMenuStep() {
  step.value = 'menu'
}

function handleSame(targets: string[]) {
  emit('decide', { action: 'same', targets })
}
</script>

<template>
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
</template>
