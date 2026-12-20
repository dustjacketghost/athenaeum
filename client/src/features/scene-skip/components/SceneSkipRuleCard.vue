<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Loader2 } from '@lucide/vue'
import type { SceneSkipRule } from '@bookorbit/types'

import ChipInput from '@/components/ui/ChipInput.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { Button } from '@/components/ui/button'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'
import { errorMessage } from '@/lib/api-json'
import { fetchSceneSkipRule, saveSceneSkipRule } from '../api/scene-skip.api'

const { t } = useI18n()
const { ageGroups, ensureLoaded } = useAgeGroups()

const saved = ref<SceneSkipRule | null>(null)
const draft = ref<SceneSkipRule | null>(null)
const failed = ref(false)
const saving = ref(false)

function copyRule(rule: SceneSkipRule): SceneSkipRule {
  return { ...rule, ageGroupIds: [...rule.ageGroupIds], words: [...rule.words] }
}

const dirty = computed(() => saved.value !== null && draft.value !== null && JSON.stringify(saved.value) !== JSON.stringify(draft.value))

async function load() {
  failed.value = false
  try {
    const [rule] = await Promise.all([fetchSceneSkipRule(), ensureLoaded()])
    saved.value = rule
    draft.value = copyRule(rule)
  } catch {
    failed.value = true
  }
}

onMounted(() => void load())

function hasAgeGroup(id: number): boolean {
  return draft.value?.ageGroupIds.includes(id) ?? false
}

function toggleAgeGroup(id: number) {
  if (!draft.value) return
  const ids = draft.value.ageGroupIds
  draft.value.ageGroupIds = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]
}

function handleRetry() {
  void load()
}

function handleReset() {
  if (saved.value) draft.value = copyRule(saved.value)
}

async function handleSave() {
  if (!draft.value) return
  saving.value = true
  try {
    saved.value = await saveSceneSkipRule(draft.value)
    draft.value = copyRule(saved.value)
    toast.success(t('sceneSkip.rule.saved'))
  } catch (reason) {
    toast.error(errorMessage(reason, 'sceneSkip.errors.saveRule'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="rounded-xl border border-border bg-card shadow-xs" aria-labelledby="scene-skip-rule-title" data-testid="scene-skip-rule">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
      <h3 id="scene-skip-rule-title" class="text-sm font-semibold text-foreground">{{ t('sceneSkip.rule.title') }}</h3>
      <label v-if="draft" class="flex items-center gap-2 text-sm text-foreground">
        <span>{{ t('sceneSkip.rule.limited') }}</span>
        <ToggleSwitch v-model="draft.limited" :disabled="saving" data-testid="scene-skip-rule-limited" />
      </label>
    </div>

    <p v-if="failed" class="px-4 py-4 text-sm text-foreground" role="alert">
      {{ t('sceneSkip.rule.loadFailed') }}
      <button
        type="button"
        class="ms-1 font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        @click="handleRetry"
      >
        {{ t('common.retry') }}
      </button>
    </p>

    <div v-else-if="draft" class="space-y-4 px-4 py-3" :class="draft.limited ? '' : 'opacity-50'">
      <p class="text-xs text-muted-foreground">{{ draft.limited ? t('sceneSkip.rule.brief') : t('sceneSkip.rule.everyBook') }}</p>
      <fieldset class="space-y-2" :disabled="!draft.limited || saving">
        <legend class="text-xs font-medium text-foreground">{{ t('sceneSkip.rule.ageGroups') }}</legend>
        <div class="flex flex-wrap gap-2">
          <label
            v-for="group in ageGroups"
            :key="group.id"
            class="flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
          >
            <input type="checkbox" class="accent-primary" :checked="hasAgeGroup(group.id)" @change="toggleAgeGroup(group.id)" />
            {{ group.name }}
          </label>
          <label
            class="flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
          >
            <input v-model="draft.includeNoAgeGroup" type="checkbox" class="accent-primary" data-testid="scene-skip-rule-no-age" />
            {{ t('sceneSkip.rule.noAgeGroup') }}
          </label>
        </div>
      </fieldset>
      <div class="space-y-2">
        <p class="text-xs font-medium text-foreground">{{ t('sceneSkip.rule.words') }}</p>
        <ChipInput v-model="draft.words" :disabled="!draft.limited || saving" :placeholder="t('sceneSkip.rule.wordsPlaceholder')" />
        <p class="text-xs text-muted-foreground">{{ t('sceneSkip.rule.wordsHint') }}</p>
      </div>
      <div class="flex justify-end gap-2">
        <Button variant="outline" size="sm" :disabled="!dirty || saving" @click="handleReset">{{ t('common.cancel') }}</Button>
        <Button size="sm" :disabled="!dirty || saving" data-testid="scene-skip-rule-save" @click="handleSave">
          <Loader2 v-if="saving" class="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {{ t('common.save') }}
        </Button>
      </div>
    </div>
  </section>
</template>
