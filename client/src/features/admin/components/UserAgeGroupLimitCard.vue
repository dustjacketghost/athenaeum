<script setup lang="ts">
import { computed, onMounted, ref, toRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import AgeGroupBadge from '@/features/age-groups/components/AgeGroupBadge.vue'
import AgeGroupFieldIcon from '@/features/age-groups/components/AgeGroupFieldIcon.vue'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'
import { useUserAgeGroupLimit } from '@/features/age-groups/composables/useUserAgeGroupLimit'

/** Fork. Which age groups this person can see. Books in an unticked age group are hidden from them everywhere. */
const props = defineProps<{ userId?: number; isSuperuserTarget: boolean }>()

const { t } = useI18n()
const headingId = `age-group-limit-${useId()}`
const { ageGroups, loaded: groupsLoaded, ensureLoaded } = useAgeGroups()
const groupsChecked = ref(false)
const groupsFailed = computed(() => groupsChecked.value && !groupsLoaded.value)

async function loadGroups() {
  groupsChecked.value = false
  await ensureLoaded()
  groupsChecked.value = true
}

onMounted(loadGroups)

function handleRetryGroups() {
  void loadGroups()
}

const { hideUnassigned, loading, saving, loadFailed, saveFailed, dirty, canSee, toggle, toggleUnassigned, save } = useUserAgeGroupLimit(
  toRef(props, 'userId'),
)

const total = computed(() => ageGroups.value.length + 1)
const seen = computed(() => ageGroups.value.filter((group) => canSee(group.id)).length + (hideUnassigned.value ? 0 : 1))

async function handleSave() {
  await save()
}
</script>

<template>
  <section class="space-y-2 rounded-lg border border-border bg-card p-3" :aria-labelledby="headingId" data-testid="user-age-group-limit">
    <div class="flex items-center gap-2">
      <AgeGroupFieldIcon :size="14" class="text-primary" />
      <h3 :id="headingId" class="text-xs font-semibold text-foreground">{{ t('adminFeature.userForm.ageGroups.title') }}</h3>
      <span v-if="!isSuperuserTarget" aria-hidden="true" class="ms-auto text-[11px] font-semibold tabular-nums text-muted-foreground">
        {{ seen }}/{{ total }}
      </span>
    </div>

    <p v-if="isSuperuserTarget" class="settings-hint">{{ t('adminFeature.userForm.ageGroups.superuserHint') }}</p>
    <template v-else>
      <p class="settings-hint">{{ t('adminFeature.userForm.ageGroups.hint') }}</p>
      <p v-if="loadFailed || groupsFailed" class="flex items-center gap-2 text-xs text-destructive">
        {{ t('adminFeature.userForm.ageGroups.loadFailed') }}
        <button v-if="groupsFailed" type="button" class="font-semibold underline" @click="handleRetryGroups">
          {{ t('ageGroups.settings.retry') }}
        </button>
      </p>
      <div v-else class="grid gap-1 sm:grid-cols-2">
        <label
          v-for="group in ageGroups"
          :key="group.id"
          class="flex cursor-pointer items-center gap-2 rounded-xs py-1 focus-within:ring-2 focus-within:ring-ring"
        >
          <input
            type="checkbox"
            :checked="canSee(group.id)"
            :disabled="loading || saving"
            class="size-4 shrink-0 rounded-xs border-input accent-primary"
            :data-testid="`age-group-limit-${group.id}`"
            @change="toggle(group.id)"
          />
          <AgeGroupBadge :age-group-id="group.id" size="sm" :tooltip="false" />
          <span v-if="group.ages" class="truncate text-xs text-muted-foreground">{{ group.ages }}</span>
        </label>
        <label class="flex cursor-pointer items-center gap-2 rounded-xs py-1 focus-within:ring-2 focus-within:ring-ring">
          <input
            type="checkbox"
            :checked="!hideUnassigned"
            :disabled="loading || saving"
            class="size-4 shrink-0 rounded-xs border-input accent-primary"
            data-testid="age-group-limit-unassigned"
            @change="toggleUnassigned"
          />
          <span class="text-sm text-foreground">{{ t('adminFeature.userForm.ageGroups.unassigned') }}</span>
        </label>
      </div>
      <div v-if="!loadFailed && !groupsFailed" class="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" :disabled="!dirty || saving" data-testid="age-group-limit-save" @click="handleSave">
          {{ saving ? t('adminFeature.userForm.ageGroups.saving') : t('adminFeature.userForm.ageGroups.save') }}
        </Button>
        <span v-if="dirty" class="text-xs text-muted-foreground">{{ t('adminFeature.userForm.ageGroups.unsaved') }}</span>
      </div>
      <p v-if="saveFailed" class="text-xs text-destructive">{{ t('adminFeature.userForm.ageGroups.saveFailed') }}</p>
    </template>
  </section>
</template>
