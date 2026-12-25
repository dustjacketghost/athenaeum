<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, Sparkles } from '@lucide/vue'
import type { MetadataCandidate, MetadataProviderInfo, MetadataProviderKey, TaxonomyListKind } from '@bookorbit/types'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { isWordPickField, type DiffField, type MatchWordPick } from '@/features/book/composables/useMetadataDiff'
import { getCandidateList } from '@/features/book/lib/metadata-diff-fields'
import { candidateKey } from '@/features/book/lib/metadata-match'
import { getProviderLabel, providerBadgeStyle } from '@/features/book/lib/metadata-fetch'
import type { TaxonomyQuickDecision } from '../../composables/useTaxonomyQuickDecide'
import { useMatchWordLanding } from '../../composables/useMatchWordLanding'
import {
  addWords,
  agreedWords,
  buildWordBank,
  isPicked,
  MATCH_WORD_PICKS,
  pickFieldOf,
  picksFromList,
  toggleWord,
  wordKey,
  type BankOffWord,
  type BankWord,
  type WordTarget,
  type WordTargetKind,
} from '../../lib/match-word-picks'
import TaxonomyDecideMenu from '../TaxonomyDecideMenu.vue'

const LONG_PRESS_MS = 500

const props = defineProps<{
  field: DiffField
  candidate: MetadataCandidate
  providers: MetadataProviderInfo[]
}>()

const { t } = useI18n()
const context = inject(MATCH_WORD_PICKS, null)
const landing = useMatchWordLanding()
const openWord = ref<string | null>(null)
const agreeTipOpen = ref(false)
let pressTimer: ReturnType<typeof setTimeout> | null = null
let pressOpened = false

onMounted(() => void landing.load())
onBeforeUnmount(clearPress)

const rowKind = computed<TaxonomyListKind>(() => (props.field.key === 'tags' ? 'tag' : 'genre'))
const locked = computed(() => props.field.isLocked)

function classifyRow(word: string) {
  return landing.classify(word, rowKind.value)
}

const sources = computed(() => {
  const byResult = new Map<string, { candidate: MetadataCandidate; words: string[] }>()
  // Results already picked from stay on offer, so opening another result or hiding a site keeps the picks.
  const pickedFrom = (props.field.pickedWords ?? []).flatMap((pick) => pick.from)
  for (const candidate of [props.candidate, ...(context?.alternatives.value ?? []), ...pickedFrom]) {
    const words = getCandidateList(candidate, props.field.key)
    if (!words.length) continue
    // A new search can return a picked result with other words: both its new and its picked ones count.
    const known = byResult.get(candidateKey(candidate))
    if (known) known.words = [...new Set([...known.words, ...words])]
    else byResult.set(candidateKey(candidate), { candidate, words })
  }
  return [...byResult.values()]
})

const bank = computed(() => buildWordBank(sources.value, classifyRow))
const agreed = computed(() => agreedWords(bank.value))

/** What the row holds now: words picked one by one, or a whole result's list shown as its words. */
const selection = computed<MatchWordPick[]>(() => {
  if (props.field.pickedWords) return props.field.pickedWords
  const whole = props.field.pickedCandidate
  return whole ? picksFromList(getCandidateList(whole, props.field.key), whole, classifyRow) : []
})

const offered = computed(() => {
  const keys = new Set<string>()
  const add = (target: WordTarget) => keys.add(`${pickFieldOf(target.kind)}:${wordKey(target.name)}`)
  bank.value.words.forEach(add)
  for (const entry of bank.value.pick) entry.choices.forEach(add)
  return keys
})

// A list change undone after a word was picked leaves that word off the lists: drop it from the picks too.
watch(offered, (keys) => {
  const picked = props.field.pickedWords
  if (!landing.ready.value || !picked) return
  const kept = picked.filter((pick) => keys.has(`${pick.field}:${wordKey(pick.word)}`))
  if (kept.length !== picked.length) save(kept)
})

const sections = computed(() => {
  const other: WordTargetKind = rowKind.value === 'genre' ? 'tag' : 'genre'
  const list = [
    { kind: rowKind.value, label: labelFor(rowKind.value) },
    { kind: other, label: labelFor(other) },
    { kind: 'age' as const, label: t('ageGroups.label') },
  ]
    .map((section) => ({ ...section, words: bank.value.words.filter((word) => word.kind === section.kind) }))
    .filter((section) => section.words.length)
  return list
})
const showTitles = computed(() => sections.value.length > 1 || bank.value.pick.length > 0 || bank.value.unknown.length > 0)
const hasWords = computed(() => sources.value.length > 0)

/** Short site marks, one letter unless two sites here share it. */
const marks = computed(() => {
  // Every enabled site counts, so a site keeps the same mark in both rows.
  const keys = new Set<MetadataProviderKey>([...props.providers.map((info) => info.key), ...sources.value.map((source) => source.candidate.provider)])
  const first = (key: MetadataProviderKey) => label(key).slice(0, 1).toUpperCase()
  const counts = new Map<string, number>()
  for (const key of keys) counts.set(first(key), (counts.get(first(key)) ?? 0) + 1)
  const out = new Map<MetadataProviderKey, string>()
  for (const key of keys) out.set(key, (counts.get(first(key)) ?? 0) > 1 ? label(key).slice(0, 2) : first(key))
  return out
})

function labelFor(kind: WordTargetKind): string {
  return t(kind === 'tag' ? 'book.detail.editMetadata.tagsLabel' : 'book.detail.editMetadata.genresLabel')
}

function label(provider: MetadataProviderKey): string {
  return getProviderLabel(provider, props.providers)
}

function save(next: MatchWordPick[]) {
  if (!context || locked.value || !isWordPickField(props.field.key)) return
  context.setWordPicks(props.field.key, next)
}

function toggle(word: BankWord) {
  save(toggleWord(selection.value, word, word.candidates))
}

function pickAgreed() {
  if (pressOpened) {
    pressOpened = false
    return
  }
  save(addWords(selection.value, agreed.value))
}

function choicePicked(entry: BankOffWord): WordTarget | undefined {
  return entry.choices.find((choice) => isPicked(selection.value, choice))
}

function chooseFor(entry: BankOffWord, choice: WordTarget) {
  openWord.value = null
  const current = choicePicked(entry)
  let next = current ? toggleWord(selection.value, current, entry.candidates) : selection.value
  if (current?.name !== choice.name) next = toggleWord(next, choice, entry.candidates)
  save(next)
}

function setOpen(word: string, open: boolean) {
  openWord.value = open ? word : openWord.value === word ? null : openWord.value
}

async function decide(entry: BankOffWord, decision: TaxonomyQuickDecision) {
  openWord.value = null
  if (!(await landing.quick.decide(entry.word, rowKind.value, decision))) return
  const after = classifyRow(entry.word)
  if (after.state !== 'listed') return
  let next = selection.value
  for (const target of after.targets) if (!isPicked(next, target)) next = toggleWord(next, target, entry.candidates)
  save(next)
}

function chipClass(picked: boolean): string {
  return picked ? 'border-transparent bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:enabled:bg-muted'
}

function clearPress() {
  if (pressTimer) clearTimeout(pressTimer)
  pressTimer = null
}

function handleAgreePress(event: PointerEvent) {
  if (event.pointerType !== 'touch') return
  clearPress()
  pressOpened = false
  pressTimer = setTimeout(() => {
    pressOpened = true
    agreeTipOpen.value = true
  }, LONG_PRESS_MS)
}

function handleAgreeRelease() {
  clearPress()
}
</script>

<template>
  <div
    v-if="hasWords && landing.ready.value"
    class="grid min-w-0 gap-2.5 rounded-[10px] border border-border bg-card px-2.5 py-2 @2xl/compare:col-span-2"
    data-testid="match-word-picks"
  >
    <div v-for="(section, index) in sections" :key="section.kind" class="grid gap-1.5">
      <div v-if="showTitles || (index === 0 && agreed.length)" class="flex min-h-6 items-center justify-between gap-2">
        <span v-if="showTitles" class="text-[10.5px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ section.label }}</span>
        <Tooltip v-if="index === 0 && agreed.length" v-model:open="agreeTipOpen">
          <TooltipTrigger as-child>
            <button
              type="button"
              class="ms-auto inline-flex size-7 items-center justify-center rounded-md border border-border bg-background text-foreground hover:enabled:bg-muted disabled:opacity-50"
              :aria-label="t('taxonomyLists.matchPicks.agree', { count: agreed.length })"
              :disabled="locked"
              data-testid="match-word-agree"
              @click="pickAgreed"
              @pointerdown="handleAgreePress"
              @pointerup="handleAgreeRelease"
              @pointerleave="handleAgreeRelease"
              @contextmenu.prevent
            >
              <Sparkles class="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ t('taxonomyLists.matchPicks.agree', { count: agreed.length }) }}</TooltipContent>
        </Tooltip>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="word in section.words"
          :key="word.name"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border ps-2.5 pe-1 text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :class="chipClass(isPicked(selection, word))"
          :aria-pressed="isPicked(selection, word)"
          :title="word.from.length ? t('taxonomyLists.matchPicks.from', { words: word.from.join(', ') }) : undefined"
          :disabled="locked"
          data-testid="match-word"
          @click="toggle(word)"
        >
          <span>{{ word.name }}</span>
          <span class="flex gap-0.5">
            <span v-for="provider in word.providers" :key="provider" class="rounded-full bg-card">
              <span
                class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold"
                :style="providerBadgeStyle(provider)"
                :title="label(provider)"
                >{{ marks.get(provider) }}</span
              >
            </span>
          </span>
        </button>
      </div>
    </div>

    <div v-if="bank.pick.length" class="grid gap-1.5">
      <span class="text-[10.5px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('taxonomyLists.matchPicks.pickOne') }}</span>
      <div class="flex flex-wrap gap-1.5">
        <Popover v-for="entry in bank.pick" :key="entry.word" :open="openWord === entry.word" @update:open="setOpen(entry.word, $event)">
          <PopoverTrigger as-child>
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              :class="chipClass(!!choicePicked(entry))"
              :disabled="locked"
              data-testid="match-word-pick"
            >
              {{ entry.word }}<template v-if="choicePicked(entry)">: {{ choicePicked(entry)?.name }}</template>
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" class="w-56 p-1.5">
            <button
              v-for="choice in entry.choices"
              :key="choice.name"
              type="button"
              class="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-muted"
              :class="isPicked(selection, choice) ? 'bg-primary/15 font-medium' : ''"
              @click="chooseFor(entry, choice)"
            >
              {{ choice.name }}
            </button>
          </PopoverContent>
        </Popover>
      </div>
    </div>

    <div v-if="bank.unknown.length" class="grid gap-1.5">
      <span class="text-[10.5px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('taxonomyLists.matchPicks.notOnLists') }}</span>
      <div class="flex flex-wrap gap-1.5">
        <template v-for="entry in bank.unknown" :key="entry.word">
          <Popover v-if="landing.canDecide.value" :open="openWord === entry.word" @update:open="setOpen(entry.word, $event)">
            <PopoverTrigger as-child>
              <button
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-amber-500/70 bg-background ps-2.5 pe-1 text-[12.5px] text-foreground transition-colors hover:enabled:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                :disabled="locked || landing.quick.busy.value"
                data-testid="match-word-unknown"
              >
                <span>{{ entry.word }}</span>
                <span class="flex gap-0.5">
                  <span v-for="provider in entry.providers" :key="provider" class="rounded-full bg-card">
                    <span
                      class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold"
                      :style="providerBadgeStyle(provider)"
                      :title="label(provider)"
                      >{{ marks.get(provider) }}</span
                    >
                  </span>
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" class="w-72 p-1.5">
              <TaxonomyDecideMenu
                :item="entry.word"
                :targets="landing.quick.targets.value"
                :busy="landing.quick.busy.value"
                @decide="decide(entry, $event)"
              />
            </PopoverContent>
          </Popover>
          <span
            v-else
            class="inline-flex h-8 items-center rounded-full border border-dashed border-amber-500/70 px-2.5 text-[12.5px] text-muted-foreground"
            >{{ entry.word }}</span
          >
        </template>
      </div>
    </div>

    <p
      v-if="bank.dropped.length"
      class="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground"
      :title="t('taxonomyLists.matchPicks.leftOut')"
    >
      <Ban class="size-3" :aria-label="t('taxonomyLists.matchPicks.leftOut')" />
      <span v-for="word in bank.dropped" :key="word" class="line-through">{{ word }}</span>
    </p>
  </div>
</template>
