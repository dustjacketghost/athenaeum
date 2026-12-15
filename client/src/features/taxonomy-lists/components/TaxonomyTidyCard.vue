<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { formatNumber } from '@/i18n/formatters'
import { useTaxonomyTidy } from '../composables/useTaxonomyTidy'

const props = defineProps<{ enabled: boolean; listChanges: number }>()
const emit = defineEmits<{ tidied: [] }>()

const { t } = useI18n()
const tidy = useTaxonomyTidy()
const { running, totals, checked, failed } = tidy
const confirming = ref(false)
/** A check that stopped part way says nothing reliable, unlike a tidy that saved some pages before failing. */
const checkFailed = ref(false)

watch(() => props.listChanges, tidy.forgetCheck)

const progress = computed(() => {
  const sum = totals.value
  if (!sum || sum.totalBooks === 0) return 0
  return Math.min(100, Math.round((sum.scanned / sum.totalBooks) * 100))
})

function count(key: string, value: number): string {
  return t(key, { count: value, shown: formatNumber(value) })
}

async function handleCheck() {
  const ok = await tidy.check()
  checkFailed.value = !ok
  if (!ok) toast.error(failed.value || t('taxonomyLists.tidy.checkFailed'))
}

function askApply() {
  confirming.value = true
}

function cancelApply() {
  confirming.value = false
}

async function confirmApply() {
  confirming.value = false
  checkFailed.value = false
  const ok = await tidy.apply()
  // Pages saved before a failure may have added waiting words too.
  emit('tidied')
  if (!ok) {
    toast.error(failed.value || t('taxonomyLists.tidy.failed'))
    return
  }
  toast.success(count('taxonomyLists.tidy.done', totals.value?.booksChanged ?? 0))
}
</script>

<template>
  <section class="space-y-3 rounded-lg border border-border bg-card px-4 py-4 md:px-5" data-testid="taxonomy-tidy">
    <div>
      <h2 class="settings-label">{{ t('taxonomyLists.tidy.title') }}</h2>
      <p class="settings-hint">{{ t('taxonomyLists.tidy.hint') }}</p>
    </div>

    <p v-if="!props.enabled" class="text-xs text-muted-foreground">{{ t('taxonomyLists.tidy.needsLists') }}</p>

    <template v-else>
      <div v-if="running" class="space-y-1" data-testid="taxonomy-tidy-progress">
        <div class="h-1.5 overflow-hidden rounded-full bg-muted">
          <div class="h-full bg-primary transition-[width]" :style="{ width: `${progress}%` }" />
        </div>
        <p class="text-xs tabular-nums text-muted-foreground">
          {{ t('taxonomyLists.tidy.progress', { done: formatNumber(totals?.scanned ?? 0), total: formatNumber(totals?.totalBooks ?? 0) }) }}
        </p>
      </div>

      <ul v-if="totals && !running && !checkFailed" class="space-y-1 text-sm" data-testid="taxonomy-tidy-summary">
        <li>{{ count(checked ? 'taxonomyLists.tidy.wouldChange' : 'taxonomyLists.tidy.changed', totals.booksChanged) }}</li>
        <li v-if="totals.ageGroupsFilled > 0">{{ count('taxonomyLists.tidy.ageGroups', totals.ageGroupsFilled) }}</li>
        <li v-if="totals.waitingWords > 0">{{ count('taxonomyLists.tidy.waiting', totals.waitingWords) }}</li>
        <li v-if="totals.booksLocked > 0" class="text-muted-foreground">{{ count('taxonomyLists.tidy.locked', totals.booksLocked) }}</li>
      </ul>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-md border border-border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          :disabled="running !== null"
          data-testid="taxonomy-tidy-check"
          @click="handleCheck"
        >
          {{ t('taxonomyLists.tidy.check') }}
        </button>
        <button
          type="button"
          class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          :disabled="running !== null || !checked"
          data-testid="taxonomy-tidy-apply"
          @click="askApply"
        >
          {{ t('taxonomyLists.tidy.apply') }}
        </button>
      </div>
    </template>

    <ConfirmDialog
      :open="confirming"
      :title="t('taxonomyLists.tidy.confirmTitle')"
      :description="count('taxonomyLists.tidy.confirmBody', totals?.booksChanged ?? 0)"
      :confirm-label="t('taxonomyLists.tidy.apply')"
      :busy="running !== null"
      @confirm="confirmApply"
      @cancel="cancelApply"
    />
  </section>
</template>
