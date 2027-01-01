<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ListFilter } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'

const ANY = 'any'

const model = defineModel<number | null>({ required: true })

const { t } = useI18n()
const { ageGroups, ensureLoaded } = useAgeGroups()
onMounted(ensureLoaded)

const chosen = computed(() => ageGroups.value.find((group) => group.id === model.value)?.name ?? null)
const value = computed({
  get: () => (model.value === null ? ANY : String(model.value)),
  set: (next: string) => {
    model.value = next === ANY ? null : Number(next)
  },
})
</script>

<template>
  <DropdownMenu v-if="ageGroups.length > 0">
    <DropdownMenuTrigger as-child>
      <Button size="sm" variant="outline" :class="{ 'border-primary/60 text-primary': chosen }" data-testid="romance-io-age-group">
        <ListFilter class="size-3" aria-hidden="true" />
        {{ chosen ?? t('ageGroups.label') }}
        <ChevronDown class="size-3" aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuRadioGroup v-model="value">
        <DropdownMenuRadioItem :value="ANY">{{ t('romanceIoLinks.anyAgeGroup') }}</DropdownMenuRadioItem>
        <DropdownMenuRadioItem v-for="group in ageGroups" :key="group.id" :value="String(group.id)">{{ group.name }}</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
