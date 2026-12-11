<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Permission } from '@bookorbit/types'

const props = defineProps<{
  selected: ReadonlySet<string>
  isSuperuserTarget: boolean
  mayToggle?: (permissionName: string, turningOn: boolean) => boolean
}>()

const emit = defineEmits<{ toggle: [permissionName: string] }>()

const { t } = useI18n()
const headingId = `explicit-content-${useId()}`

const allowed = computed(() => !props.selected.has(Permission.ExplicitContentBlocked))
const locked = computed(() => (props.mayToggle ? !props.mayToggle(Permission.ExplicitContentBlocked, allowed.value) : false))

function toggleAllowed() {
  emit('toggle', Permission.ExplicitContentBlocked)
}
</script>

<template>
  <section class="space-y-1.5 rounded-lg border border-border bg-card px-3 pb-2.5 pt-2" :aria-labelledby="headingId">
    <div class="flex items-center gap-2">
      <h3 :id="headingId" class="text-xs font-semibold text-foreground">{{ t('adminFeature.userForm.explicitContent.title') }}</h3>
      <span v-if="!isSuperuserTarget" aria-hidden="true" class="ms-auto text-[11px] font-semibold tabular-nums text-muted-foreground">
        {{ allowed ? '1/1' : '0/1' }}
      </span>
    </div>
    <p v-if="isSuperuserTarget" class="settings-hint">{{ t('adminFeature.userForm.explicitContent.superuserHint') }}</p>
    <label
      v-else
      class="flex items-start gap-2 rounded-xs py-1 focus-within:ring-2 focus-within:ring-ring"
      :class="locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'"
    >
      <input
        type="checkbox"
        :checked="allowed"
        :disabled="locked"
        class="mt-0.5 size-4 shrink-0 rounded-xs border-input accent-primary"
        @change="toggleAllowed"
      />
      <span class="text-sm leading-tight text-foreground">
        {{ t('adminFeature.userForm.explicitContent.allow') }}
        <span class="mt-0.5 block text-xs text-muted-foreground">{{ t('adminFeature.userForm.explicitContent.hint') }}</span>
      </span>
    </label>
  </section>
</template>
