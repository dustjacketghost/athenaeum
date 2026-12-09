<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleHelp, Dna } from '@lucide/vue'

import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useReadingDnaWidget } from '../../composables/useReadingDnaWidget'

const { data, loading, error } = useReadingDnaWidget()
const { t } = useI18n()

// The server sends the archetype as its English label, so it is mapped to a message key here.
const archetypeKeys: Record<string, string> = {
  'Night Owl Epic Specialist': 'nightOwlEpicSpecialist',
  'Steady Eclectic Explorer': 'steadyEclecticExplorer',
  'Disciplined Genre Hopper': 'disciplinedGenreHopper',
  'Early Bird Marathon Reader': 'earlyBirdMarathonReader',
  'Slow Savorer': 'slowSavorer',
  'Rapid Explorer': 'rapidExplorer',
  'Speed Demon': 'speedDemon',
  'Patient Specialist': 'patientSpecialist',
  'Deep Specialist': 'deepSpecialist',
  'Weekend Binge Reader': 'weekendBingeReader',
  'Curious Explorer': 'curiousExplorer',
  'Steady Habit Reader': 'steadyHabitReader',
  'Avid Reader': 'avidReader',
}

const archetypeDescription = computed(() => {
  const key = data.value ? archetypeKeys[data.value.archetype] : undefined
  return key ? t(`dashboard.widgets.readingDna.archetypes.${key}`) : null
})

const infoOpen = ref(false)
const infoPinned = ref(false)
const infoButton = ref<HTMLButtonElement | null>(null)

function handleInfoPointerEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse') infoOpen.value = true
}

function handleInfoPointerLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse' && !infoPinned.value) infoOpen.value = false
}

function handleInfoClick(event: MouseEvent) {
  // Hover already shows the card for a mouse, so a mouse click pins it open (or unpins it) instead of toggling it.
  if (event instanceof PointerEvent && event.pointerType === 'mouse') {
    infoPinned.value = !infoPinned.value
    infoOpen.value = true
    return
  }
  infoOpen.value = !infoOpen.value
  infoPinned.value = infoOpen.value
}

function handleInfoOpenChange(open: boolean) {
  infoOpen.value = open
  if (!open) infoPinned.value = false
}

// The button is only an anchor, not the popover's trigger, so presses on it would otherwise count as outside
// and close the card before its own click handler decides whether to unpin it.
function handleInfoInteractOutside(event: Event) {
  if (event.target instanceof Node && infoButton.value?.contains(event.target)) event.preventDefault()
}

function handleInfoAutoFocus(event: Event) {
  event.preventDefault()
}

const traitColors: Record<string, string> = {
  length: 'bg-blue-500',
  variety: 'bg-emerald-500',
  rhythm: 'bg-amber-500',
  time: 'bg-purple-500',
  speed: 'bg-rose-500',
}
</script>

<template>
  <div class="flex h-full flex-col p-3">
    <div class="mb-2 flex items-center gap-2 self-start">
      <Dna :size="16" class="text-primary" />
      <span class="text-[15px] font-semibold text-foreground">{{ t('dashboard.widgets.readingDna.title') }}</span>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex flex-1 flex-col items-center justify-center gap-3">
      <div class="h-4 w-32 animate-pulse rounded-xs bg-muted" />
      <div v-for="n in 5" :key="n" class="h-2 w-full animate-pulse rounded-full bg-muted" />
    </div>

    <!-- Error -->
    <div v-else-if="error" class="flex flex-1 items-center justify-center text-sm text-muted-foreground">
      {{ t('dashboard.common.failedToLoad') }}
    </div>

    <!-- Not enough data -->
    <div v-else-if="!data || data.booksAnalyzed < 5" class="flex flex-1 flex-col items-center justify-center gap-2">
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
        <Dna :size="16" class="text-muted-foreground" />
      </div>
      <p class="text-center text-xs text-muted-foreground">{{ t('dashboard.widgets.readingDna.notEnoughData') }}</p>
    </div>

    <!-- DNA Card -->
    <div v-else class="flex flex-1 flex-col justify-center gap-2.5">
      <div class="flex items-center justify-center gap-1">
        <p class="text-center text-sm font-bold text-foreground">"{{ data.archetype }}"</p>
        <Popover :open="infoOpen" @update:open="handleInfoOpenChange">
          <PopoverAnchor as-child>
            <button
              ref="infoButton"
              type="button"
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              :aria-label="t('dashboard.widgets.readingDna.aboutType')"
              :aria-expanded="infoOpen"
              @pointerenter="handleInfoPointerEnter"
              @pointerleave="handleInfoPointerLeave"
              @click="handleInfoClick"
            >
              <CircleHelp :size="14" aria-hidden="true" />
            </button>
          </PopoverAnchor>
          <PopoverContent
            side="bottom"
            class="w-72 max-w-[calc(100vw-2rem)] space-y-2 p-3 text-xs"
            @open-auto-focus="handleInfoAutoFocus"
            @interact-outside="handleInfoInteractOutside"
          >
            <p class="font-semibold text-foreground">{{ data.archetype }}</p>
            <p v-if="archetypeDescription" class="text-foreground">{{ archetypeDescription }}</p>
            <p class="text-muted-foreground">{{ t('dashboard.widgets.readingDna.howItWorks') }}</p>
          </PopoverContent>
        </Popover>
      </div>

      <div class="space-y-1.5">
        <div
          v-for="trait in [
            { key: 'length', label: t('dashboard.widgets.readingDna.traits.length'), score: data.lengthScore, valueLabel: data.lengthLabel },
            { key: 'variety', label: t('dashboard.widgets.readingDna.traits.variety'), score: data.varietyScore, valueLabel: data.varietyLabel },
            { key: 'rhythm', label: t('dashboard.widgets.readingDna.traits.rhythm'), score: data.rhythmScore, valueLabel: data.rhythmLabel },
            { key: 'time', label: t('dashboard.widgets.readingDna.traits.time'), score: data.timeScore, valueLabel: data.timeLabel },
            { key: 'speed', label: t('dashboard.widgets.readingDna.traits.speed'), score: data.speedScore, valueLabel: data.speedLabel },
          ]"
          :key="trait.key"
          class="flex items-center gap-2"
        >
          <span class="w-12 text-right text-[10px] text-muted-foreground">{{ trait.label }}</span>
          <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div class="h-full rounded-full transition-all duration-500" :class="traitColors[trait.key]" :style="{ width: `${trait.score}%` }" />
          </div>
          <span class="w-18 text-[10px] text-muted-foreground">{{ trait.valueLabel }}</span>
        </div>
      </div>

      <p class="text-center text-[10px] text-muted-foreground">
        {{ t('dashboard.widgets.readingDna.basedOn', { count: data.booksAnalyzed }) }}
      </p>
    </div>
  </div>
</template>
