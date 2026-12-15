<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Shapes, Tag, X } from '@lucide/vue'
import { DialogClose } from 'reka-ui'
import type { TaxonomyListKind } from '@bookorbit/types'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { letterSections } from '../../lib/taxonomy-picker'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'
import TaxonomyPickerExtras from './TaxonomyPickerExtras.vue'
import TaxonomyPickerToolbar from './TaxonomyPickerToolbar.vue'
import TaxonomyPickerWord from './TaxonomyPickerWord.vue'

/** Option C: a drawer from the side with Genres and Tags tabs, each an A to Z tick list. */
const props = defineProps<{ picker: TaxonomyPickerState; focus: TaxonomyListKind; bookTitle?: string | null }>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const tab = ref<TaxonomyListKind>(props.focus)
const list = ref<HTMLElement | null>(null)

const words = computed(() => (tab.value === 'genre' ? props.picker.shownGenres.value : props.picker.shownTags.value))
const sections = computed(() => letterSections(words.value))
const letters = computed(() => new Set(sections.value.map((section) => section.letter)))
const RAIL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const chosen = computed(() =>
  (tab.value === 'genre' ? props.picker.genreWords.value : props.picker.tagWords.value).filter((word) => props.picker.isOn(word, tab.value)),
)
const genreCount = computed(() => props.picker.genreWords.value.filter((word) => props.picker.isOn(word, 'genre')).length)
const tagCount = computed(() => props.picker.tagWords.value.filter((word) => props.picker.isOn(word, 'tag')).length)

watch(open, (isOpen) => {
  if (isOpen) tab.value = props.focus
})

function showGenres() {
  tab.value = 'genre'
}

function showTags() {
  tab.value = 'tag'
}

function setQuery(value: string) {
  props.picker.setQuery(value)
}

function setEditing(value: boolean) {
  props.picker.setEditing(value)
}

function jumpTo(letter: string) {
  list.value?.querySelector(`[data-letter="${letter}"]`)?.scrollIntoView({ block: 'start' })
}

function untick(word: string) {
  props.picker.toggle(word, tab.value)
}

function tabClass(kind: TaxonomyListKind): string {
  return tab.value === kind ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" hide-close class="w-full gap-0 border-border bg-popover p-0 sm:max-w-md" data-testid="taxonomy-picker-drawer">
      <header class="flex items-start gap-3 border-b border-border px-5 py-4">
        <Tag class="mt-0.5 size-5 text-primary" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <SheetTitle class="text-base font-semibold">{{ t('taxonomyLists.picker.title') }}</SheetTitle>
          <SheetDescription class="truncate text-xs text-muted-foreground">{{ bookTitle || t('taxonomyLists.picker.footer') }}</SheetDescription>
        </div>
        <DialogClose class="rounded-md p-1 text-muted-foreground hover:text-foreground" :aria-label="t('taxonomyLists.picker.close')">
          <X class="size-5" aria-hidden="true" />
        </DialogClose>
      </header>

      <div class="flex gap-1 border-b border-border px-5 pt-3" role="tablist">
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'genre'"
          class="flex items-center gap-1.5 border-b-2 px-3 pb-2 text-sm"
          :class="tabClass('genre')"
          @click="showGenres"
        >
          <Shapes class="size-4" aria-hidden="true" />{{ t('taxonomyLists.picker.genres') }}
          <span class="rounded-full bg-muted px-1.5 text-[11px]">{{ genreCount }}</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'tag'"
          class="flex items-center gap-1.5 border-b-2 px-3 pb-2 text-sm"
          :class="tabClass('tag')"
          @click="showTags"
        >
          <Tag class="size-4" aria-hidden="true" />{{ t('taxonomyLists.picker.tags') }}
          <span class="rounded-full bg-muted px-1.5 text-[11px]">{{ tagCount }}</span>
        </button>
      </div>

      <div class="space-y-3 border-b border-border px-5 py-3">
        <TaxonomyPickerToolbar
          :query="picker.query.value"
          :editing="picker.editing.value"
          :placeholder="tab === 'genre' ? t('taxonomyLists.picker.searchGenres') : t('taxonomyLists.picker.searchTags')"
          :can-manage="picker.canManage.value"
          @update:query="setQuery"
          @update:editing="setEditing"
        />
        <div v-if="chosen.length > 0 && !picker.editing.value">
          <div class="mb-1.5 text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('taxonomyLists.picker.onThisBook') }}</div>
          <div class="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
            <span
              v-for="word in chosen"
              :key="word"
              class="flex items-center gap-1 rounded-full border border-primary/50 bg-primary/15 px-2 py-0.5 text-xs"
            >
              {{ word }}
              <button
                type="button"
                class="text-muted-foreground hover:text-foreground"
                :disabled="picker.locked(tab)"
                :aria-label="t('components.ui.chipInput.remove', { value: word })"
                @click="untick(word)"
              >
                <X class="size-3" aria-hidden="true" />
              </button>
            </span>
          </div>
        </div>
        <TaxonomyPickerExtras :picker="picker" />
      </div>

      <div class="flex min-h-0 flex-1">
        <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-4 pb-4" data-testid="taxonomy-picker-list">
          <template v-for="section in sections" :key="section.letter">
            <div :data-letter="section.letter" class="sticky top-0 z-10 bg-popover px-1 pt-2 pb-1 text-xs font-bold text-primary">
              {{ section.letter }}
            </div>
            <TaxonomyPickerWord v-for="word in section.words" :key="word" :picker="picker" :word="word" :kind="tab" variant="row" />
          </template>
          <p v-if="sections.length === 0" class="px-1 pt-3 text-sm text-muted-foreground">{{ t('taxonomyLists.picker.noMatch') }}</p>
        </div>
        <nav class="flex w-6 flex-col items-center justify-between py-2 text-[10px]" :aria-label="t('taxonomyLists.picker.letters')">
          <button
            v-for="letter in RAIL"
            :key="letter"
            type="button"
            class="leading-none disabled:cursor-default"
            :class="letters.has(letter) ? 'font-bold text-primary' : 'text-muted-foreground'"
            :disabled="!letters.has(letter)"
            @click="jumpTo(letter)"
          >
            {{ letter }}
          </button>
        </nav>
      </div>

      <footer class="flex items-center gap-3 border-t border-border px-5 py-3">
        <span class="flex-1 text-xs text-muted-foreground">{{ t('taxonomyLists.picker.footer') }}</span>
        <DialogClose as-child>
          <button type="button" class="h-9 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground" data-testid="taxonomy-picker-done">
            {{ t('taxonomyLists.picker.done') }}
          </button>
        </DialogClose>
      </footer>
    </SheetContent>
  </Sheet>
</template>
