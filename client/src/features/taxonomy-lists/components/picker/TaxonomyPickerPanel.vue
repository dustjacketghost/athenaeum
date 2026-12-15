<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Tag, X } from '@lucide/vue'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { TaxonomyListKind } from '@bookorbit/types'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'
import TaxonomyPickerExtras from './TaxonomyPickerExtras.vue'
import TaxonomyPickerNewWord from './TaxonomyPickerNewWord.vue'
import TaxonomyPickerToolbar from './TaxonomyPickerToolbar.vue'
import TaxonomyPickerWord from './TaxonomyPickerWord.vue'

/** Option B: every genre and tag as pills, tags under their group headings, in one pop-out panel. */
const props = defineProps<{ picker: TaxonomyPickerState; focus: TaxonomyListKind }>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const tagsHeading = ref<HTMLElement | null>(null)

const HEADING = 'mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase'

function countIn(words: readonly string[], kind: TaxonomyListKind): number {
  return words.filter((word) => props.picker.isOn(word, kind)).length
}

function setQuery(value: string) {
  props.picker.setQuery(value)
}

function setEditing(value: boolean) {
  props.picker.setEditing(value)
}

watch(open, async (isOpen) => {
  if (!isOpen || props.focus !== 'tag') return
  await nextTick()
  tagsHeading.value?.scrollIntoView({ block: 'start' })
})
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogContent
        class="fixed z-50 flex flex-col overflow-hidden border border-border bg-popover text-popover-foreground shadow-2xl outline-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:rounded-t-2xl sm:top-[6vh] sm:left-1/2 sm:max-h-[86vh] sm:w-[min(800px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:rounded-xl"
        data-testid="taxonomy-picker-panel"
      >
        <header class="flex flex-col gap-3 border-b border-border px-4 py-3">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <DialogTitle class="text-sm font-semibold">{{ t('taxonomyLists.picker.title') }}</DialogTitle>
              <DialogDescription class="text-xs text-muted-foreground">
                {{
                  picker.editing.value
                    ? t('taxonomyLists.picker.editingHint')
                    : t('taxonomyLists.picker.chosen', {
                        genres: countIn(picker.genreWords.value, 'genre'),
                        tags: countIn(picker.tagWords.value, 'tag'),
                      })
                }}
              </DialogDescription>
            </div>
            <DialogClose class="rounded-md p-1 text-muted-foreground hover:text-foreground" :aria-label="t('taxonomyLists.picker.close')">
              <X class="size-4" aria-hidden="true" />
            </DialogClose>
          </div>
          <TaxonomyPickerToolbar
            :query="picker.query.value"
            :editing="picker.editing.value"
            @update:query="setQuery"
            @update:editing="setEditing"
            :placeholder="t('taxonomyLists.picker.search')"
            :can-manage="picker.canManage.value"
          />
        </header>

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <TaxonomyPickerExtras :picker="picker" />

          <section v-if="picker.shownGenres.value.length > 0 || picker.editing.value" data-testid="taxonomy-picker-genres">
            <h3 :class="HEADING">
              {{ t('taxonomyLists.picker.genres') }}
              <span class="font-normal tracking-normal normal-case">{{ t('taxonomyLists.picker.genresHint') }}</span>
            </h3>
            <div class="flex flex-wrap gap-1.5">
              <TaxonomyPickerWord v-for="word in picker.shownGenres.value" :key="word" :picker="picker" :word="word" kind="genre" variant="pill" />
              <TaxonomyPickerNewWord v-if="picker.editing.value" :picker="picker" kind="genre" :group="null" />
            </div>
          </section>

          <div ref="tagsHeading" class="flex items-center gap-1.5 pt-1 text-xs font-semibold text-foreground/80">
            <Tag class="size-3.5" aria-hidden="true" />{{ t('taxonomyLists.picker.tags') }}
          </div>
          <section v-for="group in picker.shownGroups.value" :key="group.name ?? ''" data-testid="taxonomy-picker-group">
            <h3 :class="HEADING">
              {{ group.name ?? t('taxonomyLists.picker.otherTags') }}
              <span v-if="countIn(group.tags, 'tag') > 0" class="rounded-full bg-primary/20 px-1.5 text-[10px] tracking-normal text-primary">{{
                countIn(group.tags, 'tag')
              }}</span>
            </h3>
            <div class="flex flex-wrap gap-1.5">
              <TaxonomyPickerWord v-for="word in group.tags" :key="word" :picker="picker" :word="word" kind="tag" variant="pill" />
              <TaxonomyPickerNewWord v-if="picker.editing.value" :picker="picker" kind="tag" :group="group.name" />
            </div>
          </section>
          <p v-if="picker.shownTags.value.length === 0" class="text-xs text-muted-foreground">{{ t('taxonomyLists.picker.noTags') }}</p>
        </div>

        <footer class="flex items-center gap-3 border-t border-border px-4 py-2.5">
          <span class="flex-1 text-xs text-muted-foreground">{{ t('taxonomyLists.picker.footer') }}</span>
          <DialogClose as-child>
            <button
              type="button"
              class="h-8 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
              data-testid="taxonomy-picker-done"
            >
              {{ t('taxonomyLists.picker.done') }}
            </button>
          </DialogClose>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
