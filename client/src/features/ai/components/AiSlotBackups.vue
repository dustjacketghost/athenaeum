<script setup lang="ts">
import { computed, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDown, ArrowUp, Plus, X } from '@lucide/vue'
import { AI_MODEL_MAX_LENGTH, AI_SLOT_MAX_BACKUPS, type AiConnection, type AiModelInfo, type AiModelList } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { formatTokenPriceShort } from '../lib/ai-format'
import type { AiBackupDraft } from '../lib/ai-slot-backups'

/**
 * Fork: a slot's backup models, tried in this order after the slot's own model. The first one can
 * move up to become the slot's own model, so all three can be put in any order.
 */
const props = defineProps<{
  connections: AiConnection[]
  modelLists: Record<number, AiModelList | 'loading' | 'error'>
  /** No backups without a model of the slot's own. */
  disabled: boolean
}>()

const backups = defineModel<AiBackupDraft[]>({ required: true })

const emit = defineEmits<{
  needModels: [connectionId: number, force: boolean]
  promote: []
}>()

const { t } = useI18n()
const id = useId()

const canAdd = computed(() => !props.disabled && backups.value.length < AI_SLOT_MAX_BACKUPS)

watch(
  () => backups.value.map((entry) => entry.connectionId).join(','),
  () => {
    for (const entry of backups.value) if (entry.connectionId) emit('needModels', Number(entry.connectionId), false)
  },
  { immediate: true },
)

function listFor(entry: AiBackupDraft): AiModelList | null {
  const list = entry.connectionId ? props.modelLists[Number(entry.connectionId)] : undefined
  return list && typeof list === 'object' ? list : null
}

function infoFor(entry: AiBackupDraft, model: string): AiModelInfo | null {
  return listFor(entry)?.models.find((item) => item.id === model) ?? null
}

function priceText(entry: AiBackupDraft): string {
  if (!entry.prices) return entry.model.trim() ? t('settings.admin.ai.models.noPrice') : ''
  return t('settings.admin.ai.models.priceCell', {
    input: formatTokenPriceShort(entry.prices.input),
    output: formatTokenPriceShort(entry.prices.output),
  })
}

function replace(index: number, change: Partial<AiBackupDraft>) {
  backups.value = backups.value.map((entry, at) => (at === index ? { ...entry, ...change } : entry))
}

function handleAdd() {
  if (!canAdd.value) return
  const first = props.connections.find((entry) => entry.usable)
  backups.value = [...backups.value, { connectionId: first ? String(first.id) : '', model: '', prices: null, maxOutputTokens: null }]
}

function handleConnection(index: number, event: Event) {
  replace(index, { connectionId: (event.target as HTMLSelectElement).value, model: '', prices: null, maxOutputTokens: null })
}

/** A model picked from the list brings its prices and output limit; one typed by hand has none. */
function handleModel(index: number, event: Event) {
  const model = (event.target as HTMLInputElement).value
  const info = infoFor(backups.value[index]!, model.trim())
  replace(index, { model, prices: info?.prices ?? null, maxOutputTokens: info?.maxOutputTokens ?? null })
}

function handleUp(index: number) {
  if (index === 0) {
    emit('promote')
    return
  }
  const next = [...backups.value]
  ;[next[index - 1], next[index]] = [next[index]!, next[index - 1]!]
  backups.value = next
}

function handleDown(index: number) {
  const next = [...backups.value]
  ;[next[index], next[index + 1]] = [next[index + 1]!, next[index]!]
  backups.value = next
}

function handleRemove(index: number) {
  backups.value = backups.value.filter((_entry, at) => at !== index)
}
</script>

<template>
  <section class="mt-4" :aria-labelledby="`${id}-title`" data-testid="ai-slot-backups">
    <h4 :id="`${id}-title`" class="text-[13px] font-medium text-foreground">{{ t('settings.admin.ai.models.backups.title') }}</h4>
    <p class="mt-0.5 text-xs leading-4 text-muted-foreground">{{ t('settings.admin.ai.models.backups.brief') }}</p>

    <ol v-if="backups.length" class="mt-2.5 flex flex-col gap-2">
      <li
        v-for="(entry, index) in backups"
        :key="index"
        class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-md border border-border bg-card p-2 md:grid-cols-[88px_minmax(0,0.8fr)_minmax(0,1.6fr)_auto_auto]"
        data-testid="ai-slot-backup"
      >
        <span class="text-xs font-medium text-muted-foreground max-md:col-span-2">
          {{ t('settings.admin.ai.models.backups.position', { number: index + 1 }) }}
        </span>
        <select
          :id="`${id}-connection-${index}`"
          :value="entry.connectionId"
          class="settings-control max-md:col-span-2"
          :aria-label="t('settings.admin.ai.models.backups.providerLabel', { number: index + 1 })"
          :disabled="disabled"
          data-testid="ai-slot-backup-connection"
          @change="handleConnection(index, $event)"
        >
          <option value="">{{ t('settings.admin.ai.models.none') }}</option>
          <option v-for="option in connections" :key="option.id" :value="String(option.id)" :disabled="!option.usable">{{ option.name }}</option>
        </select>
        <input
          :id="`${id}-model-${index}`"
          :value="entry.model"
          type="text"
          class="settings-control min-w-0 font-mono text-[13px] max-md:col-span-2"
          :list="listFor(entry)?.listed ? `${id}-models-${index}` : undefined"
          :maxlength="AI_MODEL_MAX_LENGTH"
          :disabled="disabled || !entry.connectionId"
          :placeholder="t('settings.admin.ai.models.modelPlaceholder')"
          :aria-label="t('settings.admin.ai.models.backups.modelLabel', { number: index + 1 })"
          autocomplete="off"
          spellcheck="false"
          data-testid="ai-slot-backup-model"
          @input="handleModel(index, $event)"
        />
        <datalist v-if="listFor(entry)?.listed" :id="`${id}-models-${index}`">
          <option v-for="model in listFor(entry)!.models" :key="model.id" :value="model.id">{{ model.name ?? model.id }}</option>
        </datalist>
        <span class="text-xs whitespace-nowrap text-muted-foreground tabular-nums" data-testid="ai-slot-backup-price">{{ priceText(entry) }}</span>
        <div class="flex items-center justify-end gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :disabled="disabled || !entry.model.trim()"
            :aria-label="t('settings.admin.ai.models.backups.moveUp', { number: index + 1 })"
            :title="index === 0 ? t('settings.admin.ai.models.backups.makeFirst') : t('settings.admin.ai.models.backups.moveUpShort')"
            data-testid="ai-slot-backup-up"
            @click="handleUp(index)"
          >
            <ArrowUp class="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :disabled="disabled || index === backups.length - 1"
            :aria-label="t('settings.admin.ai.models.backups.moveDown', { number: index + 1 })"
            :title="t('settings.admin.ai.models.backups.moveDownShort')"
            data-testid="ai-slot-backup-down"
            @click="handleDown(index)"
          >
            <ArrowDown class="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('settings.admin.ai.models.backups.remove', { number: index + 1 })"
            :title="t('settings.admin.ai.models.backups.removeShort')"
            data-testid="ai-slot-backup-remove"
            @click="handleRemove(index)"
          >
            <X class="size-4" />
          </Button>
        </div>
      </li>
    </ol>

    <Button v-if="canAdd" type="button" variant="outline" size="sm" class="mt-2.5" data-testid="ai-slot-backup-add" @click="handleAdd">
      <Plus class="size-3.5" />
      {{ t('settings.admin.ai.models.backups.add') }}
    </Button>
    <p v-else-if="disabled" class="mt-2 text-xs text-muted-foreground">{{ t('settings.admin.ai.models.backups.needModel') }}</p>
  </section>
</template>
