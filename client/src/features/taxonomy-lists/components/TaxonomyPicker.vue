<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { LayoutGrid, PanelRight } from '@lucide/vue'
import type { TaxonomyListKind } from '@bookorbit/types'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'
import { usePickerStyle } from '../composables/usePickerStyle'
import { useTaxonomyPicker } from '../composables/useTaxonomyPicker'
import TaxonomyPickerDrawer from './picker/TaxonomyPickerDrawer.vue'
import TaxonomyPickerPanel from './picker/TaxonomyPickerPanel.vue'

/**
 * Fork. The "Browse" button beside a book editor's Genres or Tags label, and the picker it opens: the
 * pop-out panel or the side drawer, as chosen in Settings > Metadata > Genres & Tags. Shown only
 * while the approved lists are on, since the picker offers list words.
 */
const props = defineProps<{
  focus: TaxonomyListKind
  genresLocked?: boolean
  tagsLocked?: boolean
  /** Names what the boxes belong to, such as the file or book being edited. */
  scope?: unknown
  bookTitle?: string | null
}>()

const genresModel = defineModel<string[]>('genres', { required: true })
const tagsModel = defineModel<string[]>('tags', { required: true })

const { t } = useI18n()
const { policy, load: loadPolicy } = useGenrePolicy()
const { style } = usePickerStyle()
const open = ref(false)

const genres = computed({ get: () => genresModel.value, set: (value: string[]) => (genresModel.value = value) })
const tags = computed({ get: () => tagsModel.value, set: (value: string[]) => (tagsModel.value = value) })
const picker = useTaxonomyPicker(genres, tags, {
  scope: () => props.scope,
  genresLocked: () => props.genresLocked === true,
  tagsLocked: () => props.tagsLocked === true,
})

const available = computed(() => policy.value.fromLists === true)
const label = computed(() => (props.focus === 'genre' ? t('taxonomyLists.picker.browseGenres') : t('taxonomyLists.picker.browseTags')))

onMounted(loadPolicy)

function openPicker() {
  picker.query.value = ''
  picker.editing.value = false
  open.value = true
  void picker.load()
}
</script>

<template>
  <template v-if="available">
    <button
      type="button"
      class="flex items-center gap-1 rounded-md border border-primary/50 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-primary hover:bg-primary/20"
      :title="label"
      :aria-label="label"
      :data-testid="`taxonomy-picker-open-${focus}`"
      @click="openPicker"
    >
      <LayoutGrid v-if="style === 'panel'" class="size-3.5" aria-hidden="true" />
      <PanelRight v-else class="size-3.5" aria-hidden="true" />
      {{ t('taxonomyLists.picker.browse') }}
    </button>
    <TaxonomyPickerPanel v-if="style === 'panel'" v-model:open="open" :picker="picker" :focus="focus" />
    <TaxonomyPickerDrawer v-else v-model:open="open" :picker="picker" :focus="focus" :book-title="bookTitle" />
  </template>
</template>
