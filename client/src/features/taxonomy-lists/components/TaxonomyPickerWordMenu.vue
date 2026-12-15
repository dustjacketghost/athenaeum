<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, ArrowLeftRight, ChevronRight, FolderInput, Pencil, Trash2 } from '@lucide/vue'
import { MAX_TAXONOMY_WORD_LENGTH, type TaxonomyListKind } from '@bookorbit/types'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import TaxonomyGroupChooser from './TaxonomyGroupChooser.vue'

const props = defineProps<{
  word: string
  kind: TaxonomyListKind
  group: string | null
  groups: string[]
  busy?: boolean
}>()

const emit = defineEmits<{
  rename: [name: string]
  group: [group: string | null]
  kind: [kind: TaxonomyListKind]
  remove: []
}>()

const { t } = useI18n()
const open = ref(false)
const step = ref<'menu' | 'rename' | 'group' | 'remove'>('menu')
const name = ref('')
const nameInput = ref<HTMLInputElement | null>(null)

const ROW = 'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50'

watch(open, (isOpen) => {
  if (isOpen) step.value = 'menu'
})

async function showRename() {
  name.value = props.word
  step.value = 'rename'
  await nextTick()
  nameInput.value?.focus()
  nameInput.value?.select()
}

function showGroup() {
  step.value = 'group'
}

function showRemove() {
  step.value = 'remove'
}

function backToMenu() {
  step.value = 'menu'
}

function submitRename() {
  const next = name.value.trim().replace(/\s+/g, ' ')
  open.value = false
  if (next && next !== props.word) emit('rename', next)
}

function handleGroup(group: string | null) {
  open.value = false
  emit('group', group)
}

function handleKind() {
  open.value = false
  emit('kind', props.kind === 'genre' ? 'tag' : 'genre')
}

function handleRemove() {
  open.value = false
  emit('remove')
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <slot />
    </PopoverTrigger>
    <PopoverContent align="start" class="w-72 p-1.5" data-testid="taxonomy-picker-word-menu">
      <div class="mb-1 flex items-center gap-2 border-b border-border px-2.5 pt-1 pb-2">
        <button
          v-if="step !== 'menu'"
          type="button"
          class="text-muted-foreground hover:text-foreground"
          :aria-label="t('taxonomyLists.quick.back')"
          @click="backToMenu"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
        </button>
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm font-semibold">{{ word }}</div>
          <div class="text-xs text-muted-foreground">
            {{
              kind === 'genre'
                ? t('taxonomyLists.picker.onGenreList')
                : group
                  ? t('taxonomyLists.picker.inGroup', { group })
                  : t('taxonomyLists.picker.onTagList')
            }}
          </div>
        </div>
      </div>

      <template v-if="step === 'menu'">
        <button type="button" :class="ROW" :disabled="busy" data-testid="picker-word-rename" @click="showRename">
          <Pencil class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="flex-1">{{ t('taxonomyLists.picker.rename') }}</span>
        </button>
        <button v-if="kind === 'tag'" type="button" :class="ROW" :disabled="busy" data-testid="picker-word-group" @click="showGroup">
          <FolderInput class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="flex-1">{{ t('taxonomyLists.picker.changeGroup') }}</span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
        <button type="button" :class="ROW" :disabled="busy" data-testid="picker-word-kind" @click="handleKind">
          <ArrowLeftRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="flex-1">{{ kind === 'genre' ? t('taxonomyLists.lists.moveToTags') : t('taxonomyLists.lists.moveToGenres') }}</span>
        </button>
        <button type="button" :class="ROW" :disabled="busy" data-testid="picker-word-remove" @click="showRemove">
          <Trash2 class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span class="flex-1 text-destructive">{{ t('taxonomyLists.picker.removeFromList') }}</span>
        </button>
      </template>

      <form v-else-if="step === 'rename'" class="flex flex-col gap-2 p-1.5" @submit.prevent="submitRename">
        <input
          ref="nameInput"
          v-model="name"
          :maxlength="MAX_TAXONOMY_WORD_LENGTH"
          class="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
          :aria-label="t('taxonomyLists.lists.renameLabel', { name: word })"
        />
        <p class="text-xs text-muted-foreground">{{ t('taxonomyLists.picker.renameNote') }}</p>
        <button type="submit" class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground" :disabled="busy || !name.trim()">
          {{ t('taxonomyLists.quick.sameSave') }}
        </button>
      </form>

      <TaxonomyGroupChooser v-else-if="step === 'group'" :groups="groups" :current="group" :busy="busy" @choose="handleGroup" />

      <div v-else class="flex flex-col gap-2 p-1.5" data-testid="picker-word-remove-confirm">
        <p class="text-sm">{{ t('taxonomyLists.lists.removeTitle', { name: word }) }}</p>
        <p class="text-xs text-muted-foreground">{{ t('taxonomyLists.lists.removeBody') }}</p>
        <button type="button" class="h-8 rounded-md bg-destructive px-3 text-xs font-medium text-white" :disabled="busy" @click="handleRemove">
          {{ t('taxonomyLists.lists.remove') }}
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>
