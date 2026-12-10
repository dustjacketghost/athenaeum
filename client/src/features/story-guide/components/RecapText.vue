<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { connectionText } from '../lib/constellation-copy'
import { RECAP_PERSON_MAX_TIES, recapSegments, type RecapPerson } from '../lib/recap-names'

const props = defineProps<{ text: string; people: RecapPerson[] }>()

const { t } = useI18n()

const segments = computed(() => recapSegments(props.text, props.people))

function shownTies(person: RecapPerson) {
  return person.ties.slice(0, RECAP_PERSON_MAX_TIES)
}
</script>

<template>
  <template v-for="(segment, i) in segments" :key="i">
    <Popover v-if="segment.person">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="rounded-xs text-primary underline decoration-dotted decoration-1 underline-offset-[3px] hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="recap-name"
          v-text="segment.text"
        />
      </PopoverTrigger>
      <PopoverContent align="start" class="w-80 max-w-[calc(100vw-2rem)] p-3.5" data-testid="recap-person">
        <p class="text-[15px] font-semibold text-foreground">{{ segment.person.name }}</p>
        <p v-if="segment.person.note" class="mt-1 text-[13px] leading-snug text-muted-foreground">{{ segment.person.note }}</p>
        <ul v-if="segment.person.ties.length > 0" class="mt-2.5 divide-y divide-border border-t border-border">
          <li
            v-for="tie in shownTies(segment.person)"
            :key="`${tie.type}-${tie.otherName}-${tie.outgoing}`"
            class="flex items-baseline justify-between gap-3 py-1.5 text-[13px]"
          >
            <span class="text-foreground">{{ connectionText(tie) }}</span>
            <span v-if="tie.bookNumber" class="shrink-0 text-[11px] text-muted-foreground">
              {{ t('book.detail.story.recap.bookNumber', { number: tie.bookNumber }) }}
            </span>
          </li>
        </ul>
        <p v-else class="mt-2 text-[12px] text-muted-foreground">{{ t('book.detail.story.recap.people.noTies') }}</p>
        <p v-if="segment.person.bookNumber" class="mt-2 text-[11px] text-muted-foreground">
          {{ t('book.detail.story.recap.people.asOf', { number: segment.person.bookNumber }) }}
        </p>
      </PopoverContent>
    </Popover>
    <template v-else>{{ segment.text }}</template>
  </template>
</template>
