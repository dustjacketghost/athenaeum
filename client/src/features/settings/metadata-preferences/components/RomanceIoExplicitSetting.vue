<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ROMANCE_IO_EXPLICIT_LEVELS } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import type { RomanceIoExplicitLevel, RomanceIoExplicitStatus } from '@bookorbit/types'

const props = defineProps<{ status: RomanceIoExplicitStatus | null; loadFailed: boolean; saveFailed: boolean; disabled: boolean }>()
const level = defineModel<RomanceIoExplicitLevel | null>({ required: true })

const { t } = useI18n()

const NAMES = {
  0: { short: 'off', long: null },
  3: { short: 'from3', long: 'openDoor' },
  4: { short: 'from4', long: 'explicitOpenDoor' },
  5: { short: 'only5', long: 'explicitAndPlentiful' },
} as const satisfies Record<RomanceIoExplicitLevel, { short: string; long: string | null }>

const options = computed(() =>
  ROMANCE_IO_EXPLICIT_LEVELS.map((value) => {
    const { short, long } = NAMES[value]
    return {
      value,
      short: t(`settings.metadata.externalProviders.romanceIo.levels.${short}`),
      long: long ? t(`settings.metadata.externalProviders.romanceIo.levels.${long}`) : '',
    }
  }),
)

/** Off, or a higher level than before: flags nobody reviewed go away on save. */
const removesFlags = computed(() => {
  const status = props.status
  if (!status || level.value === null || status.marked === 0 || status.fromLevel === 0) return false
  return level.value === 0 || level.value > status.fromLevel
})

const line = computed(() => {
  const status = props.status
  if (!status) return ''
  if (removesFlags.value) {
    return level.value === 0
      ? t('settings.metadata.externalProviders.romanceIo.removesAllFlags')
      : t('settings.metadata.externalProviders.romanceIo.removesFlags')
  }
  if (status.fromLevel === 0) return ''
  if (!status.active) return t('settings.metadata.externalProviders.romanceIo.inactive')
  const progress = t('settings.metadata.externalProviders.romanceIo.progress', {
    checked: formatNumber(status.checked),
    total: formatNumber(status.total),
    marked: formatNumber(status.marked),
  })
  return status.waiting ? `${progress} ${t('settings.metadata.externalProviders.romanceIo.waiting')}` : progress
})
</script>

<template>
  <fieldset :disabled="disabled || status === null" data-testid="romance-io-explicit">
    <legend class="settings-label">{{ t('settings.metadata.externalProviders.romanceIo.title') }}</legend>
    <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <label
        v-for="option in options"
        :key="option.value"
        class="flex min-h-14 cursor-pointer flex-col rounded-lg border px-2.5 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ring"
        :class="level === option.value ? 'border-primary bg-primary/15' : 'border-border hover:bg-muted/50'"
      >
        <input v-model="level" type="radio" name="romance-io-explicit-level" class="sr-only" :value="option.value" />
        <span class="text-sm font-bold" :class="level === option.value ? 'text-primary' : 'text-foreground'">{{ option.short }}</span>
        <span v-if="option.long" class="text-[11px] leading-tight text-muted-foreground">{{ option.long }}</span>
      </label>
    </div>
    <p v-if="loadFailed || saveFailed" role="alert" class="mt-2 text-xs text-destructive">
      {{ saveFailed ? t('settings.metadata.externalProviders.romanceIo.saveFailed') : t('settings.metadata.externalProviders.romanceIo.loadFailed') }}
    </p>
    <p v-else-if="line" class="settings-hint mt-2" role="status">{{ line }}</p>
  </fieldset>
</template>
