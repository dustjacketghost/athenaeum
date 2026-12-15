<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Plus } from '@lucide/vue'
import { MAX_TAXONOMY_GROUP_LENGTH } from '@bookorbit/types'

const props = defineProps<{
  groups: string[]
  current: string | null
  busy?: boolean
}>()

const emit = defineEmits<{ choose: [group: string | null] }>()

const { t } = useI18n()
const newGroup = ref('')

const ROW = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50'

function chooseGroup(group: string) {
  if (group !== props.current) emit('choose', group)
}

function chooseNone() {
  if (props.current !== null) emit('choose', null)
}

function handleNew() {
  const name = newGroup.value.trim().replace(/\s+/g, ' ')
  if (!name) return
  newGroup.value = ''
  emit('choose', name)
}
</script>

<template>
  <div class="flex flex-col gap-0.5" data-testid="taxonomy-group-chooser">
    <div class="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
      <button v-for="group in groups" :key="group" type="button" :class="ROW" :disabled="busy" @click="chooseGroup(group)">
        <Check class="size-3.5 shrink-0" :class="group === current ? 'text-primary' : 'invisible'" aria-hidden="true" />
        <span class="flex-1">{{ group }}</span>
      </button>
    </div>
    <button type="button" :class="ROW" :disabled="busy" @click="chooseNone">
      <Check class="size-3.5 shrink-0" :class="current === null ? 'text-primary' : 'invisible'" aria-hidden="true" />
      <span class="flex-1 text-muted-foreground">{{ t('taxonomyLists.picker.noGroup') }}</span>
    </button>
    <form class="mt-1 flex gap-1.5 border-t border-border px-1 pt-2" @submit.prevent="handleNew">
      <input
        v-model="newGroup"
        :maxlength="MAX_TAXONOMY_GROUP_LENGTH"
        class="h-7 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs"
        :placeholder="t('taxonomyLists.picker.newGroup')"
        :aria-label="t('taxonomyLists.picker.newGroup')"
      />
      <button
        type="submit"
        class="flex size-7 items-center justify-center rounded-md border border-border"
        :disabled="busy || !newGroup.trim()"
        :aria-label="t('taxonomyLists.picker.addGroup')"
      >
        <Plus class="size-3.5" aria-hidden="true" />
      </button>
    </form>
  </div>
</template>
