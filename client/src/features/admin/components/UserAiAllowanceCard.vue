<script setup lang="ts">
import { computed, toRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Sparkles } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatAiCost, formatDollars } from '@/features/ai/lib/ai-format'
import { useUserAiAllowance } from '../composables/useUserAiAllowance'
import { AI_FEATURE_PERMISSIONS } from '../lib/permission-presets'

const props = defineProps<{ userId?: number; isSuperuserTarget: boolean; selected: ReadonlySet<string> }>()

const { t } = useI18n()
const inputId = `ai-allowance-${useId()}`
const { allowance, draft, loading, saving, loadFailed, saveFailed, invalid, dirty, save } = useUserAiAllowance(toRef(props, 'userId'))

const spentLine = computed(() => {
  const value = allowance.value
  if (!value) return null
  const spent = formatAiCost(value.spentMicros)
  return value.monthlyLimit === null
    ? t('adminFeature.userForm.aiAllowance.spentNoLimit', { spent })
    : t('adminFeature.userForm.aiAllowance.spentOfLimit', { spent, limit: formatDollars(value.monthlyLimit) })
})

const zeroLimit = computed(() => allowance.value?.monthlyLimit === 0)
const pausedAtZero = computed(() => zeroLimit.value && AI_FEATURE_PERMISSIONS.some((permission) => props.selected.has(permission)))

async function handleSave() {
  await save()
}
</script>

<template>
  <section class="space-y-2 rounded-lg border border-border bg-card p-3" :aria-labelledby="`${inputId}-heading`">
    <div class="flex items-center gap-2">
      <Sparkles :size="14" class="text-primary" aria-hidden="true" />
      <h3 :id="`${inputId}-heading`" class="text-xs font-semibold text-foreground">{{ t('adminFeature.userForm.aiAllowance.title') }}</h3>
      <span
        v-if="allowance?.usedUp && !zeroLimit"
        class="ms-auto rounded-xs bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--pill-warning)]"
      >
        {{ t('adminFeature.userForm.aiAllowance.usedUp') }}
      </span>
    </div>

    <p v-if="isSuperuserTarget" class="settings-hint">{{ t('adminFeature.userForm.aiAllowance.superuserHint') }}</p>
    <template v-else>
      <p class="settings-hint">{{ t('adminFeature.userForm.aiAllowance.hint') }}</p>
      <p v-if="loadFailed" class="text-xs text-destructive">{{ t('adminFeature.userForm.aiAllowance.loadFailed') }}</p>
      <div v-else class="flex flex-wrap items-center gap-2">
        <label :for="inputId" class="sr-only">{{ t('adminFeature.userForm.aiAllowance.label') }}</label>
        <div class="relative w-36">
          <span class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">$</span>
          <input
            :id="inputId"
            v-model="draft"
            type="text"
            inputmode="decimal"
            :placeholder="t('adminFeature.userForm.aiAllowance.placeholder')"
            :disabled="loading || saving"
            :aria-invalid="invalid"
            class="h-9 w-full rounded-lg border border-input bg-background ps-7 pe-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <span class="text-xs text-muted-foreground">{{ t('adminFeature.userForm.aiAllowance.perMonth') }}</span>
        <Button type="button" size="sm" variant="outline" :disabled="!dirty || saving" @click="handleSave">
          {{ saving ? t('adminFeature.userForm.aiAllowance.saving') : t('adminFeature.userForm.aiAllowance.save') }}
        </Button>
      </div>
      <p v-if="invalid" class="text-xs text-destructive">{{ t('adminFeature.userForm.aiAllowance.invalid') }}</p>
      <p v-if="saveFailed" class="text-xs text-destructive">{{ t('adminFeature.userForm.aiAllowance.saveFailed') }}</p>
      <p v-if="pausedAtZero" class="text-xs font-medium text-[var(--pill-warning)]">{{ t('adminFeature.userForm.aiAllowance.zeroLimitWarning') }}</p>
      <p v-if="spentLine" class="text-xs text-muted-foreground">{{ spentLine }}</p>
    </template>
  </section>
</template>
