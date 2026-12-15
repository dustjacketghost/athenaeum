<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, CircleHelp, Equal, Shapes, Tag, X } from '@lucide/vue'
import type { TaxonomyQuickDecision, TaxonomyTarget, TaxonomyTypedWord } from '../composables/useTaxonomyQuickDecide'
import TaxonomySameAsPicker from './TaxonomySameAsPicker.vue'

const BUTTON = 'flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-medium transition-all active:scale-95 disabled:opacity-50'
const PRIMARY = `${BUTTON} bg-primary text-primary-foreground`
const SECONDARY = `${BUTTON} border border-border bg-background hover:bg-muted`

const props = defineProps<{
  typed: TaxonomyTypedWord
  targets: TaxonomyTarget[]
  busy?: boolean
}>()

const emit = defineEmits<{ decide: [TaxonomyQuickDecision]; pick: [string]; dismiss: [] }>()

const { t } = useI18n()
const sameOpen = ref(false)

watch(
  () => props.typed.word,
  () => {
    sameOpen.value = false
  },
)

/** The list of the box the word was typed into comes first. */
const firstKind = computed(() => props.typed.field)
const secondKind = computed(() => (props.typed.field === 'genre' ? 'tag' : 'genre'))
const pickTargets = computed(() => (props.typed.state === 'pick' ? props.typed.targets : []))

function kindLabel(kind: 'genre' | 'tag') {
  return kind === 'genre' ? t('taxonomyLists.quick.addGenre') : t('taxonomyLists.quick.addTag')
}

function handleFirst() {
  emit('decide', { action: firstKind.value })
}

function handleSecond() {
  emit('decide', { action: secondKind.value })
}

function handleSameToggle() {
  sameOpen.value = !sameOpen.value
}

function handleExclude() {
  emit('decide', { action: 'drop' })
}

function handleSame(targets: string[]) {
  emit('decide', { action: 'same', targets })
}

function handlePick(name: string) {
  emit('pick', name)
}

function handleDismiss() {
  emit('dismiss')
}
</script>

<template>
  <div class="mt-1.5 rounded-md border border-border bg-popover p-3" role="status" data-testid="taxonomy-typed-prompt">
    <div class="flex items-start gap-2 text-sm">
      <CircleHelp class="size-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <span v-if="typed.state === 'pick'" class="flex-1">{{
        t('taxonomyLists.quick.pickTitle', { word: typed.word, targets: pickTargets.join(' / ') })
      }}</span>
      <span v-else class="flex-1">{{ t('taxonomyLists.quick.typedNotOnLists', { word: typed.word }) }}</span>
      <button
        type="button"
        class="size-6 -mt-0.5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
        :aria-label="t('taxonomyLists.quick.dismiss')"
        @click="handleDismiss"
      >
        <X class="size-3.5" />
      </button>
    </div>
    <div v-if="typed.state === 'pick'" class="mt-2.5 flex flex-wrap gap-2">
      <button v-for="name in pickTargets" :key="name" type="button" :class="SECONDARY" @click="handlePick(name)">{{ name }}</button>
    </div>
    <template v-else>
      <div class="mt-2.5 flex flex-wrap gap-2">
        <button type="button" :class="PRIMARY" :disabled="busy" data-testid="taxonomy-typed-first" @click="handleFirst">
          <Shapes v-if="firstKind === 'genre'" class="size-3.5" />
          <Tag v-else class="size-3.5" />
          {{ kindLabel(firstKind) }}
        </button>
        <button type="button" :class="SECONDARY" :disabled="busy" data-testid="taxonomy-typed-second" @click="handleSecond">
          <Shapes v-if="secondKind === 'genre'" class="size-3.5" />
          <Tag v-else class="size-3.5" />
          {{ kindLabel(secondKind) }}
        </button>
        <button type="button" :class="SECONDARY" :disabled="busy" :aria-expanded="sameOpen" @click="handleSameToggle">
          <Equal class="size-3.5" />
          {{ t('taxonomyLists.quick.same') }}
        </button>
        <button
          type="button"
          :class="SECONDARY"
          :disabled="busy"
          :title="t('taxonomyLists.quick.excludeHint')"
          data-testid="taxonomy-typed-exclude"
          @click="handleExclude"
        >
          <Ban class="size-3.5" />
          {{ t('taxonomyLists.quick.exclude') }}
        </button>
      </div>
      <div v-if="sameOpen" class="mt-2.5 rounded-md border border-border bg-background p-1.5">
        <TaxonomySameAsPicker :word="typed.word" :targets="targets" :busy="busy" hide-back @save="handleSame" />
      </div>
    </template>
  </div>
</template>
