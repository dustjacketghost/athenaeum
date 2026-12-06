<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Loader2, Search, Sparkles } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useStoryGuideContent } from '../composables/useStoryGuideContent'
import { useStoryProgress } from '../composables/useStoryProgress'
import { chapterLabel, connectionText } from '../lib/constellation-copy'
import { chapterOptions, constellationAt, constellationMap, matchesName, type Connection, type EntityView } from '../lib/constellations'

const props = defineProps<{ bookId: number }>()

type ConstellationTab = 'characters' | 'map' | 'chapters' | 'others'
const TABS: ConstellationTab[] = ['characters', 'map', 'chapters', 'others']
const MAP_SIZE = { width: 640, height: 420 }

const { t } = useI18n()
const pickerId = useId()
const guide = useStoryGuideContent()
const { progress } = useStoryProgress(() => props.bookId)
const tab = ref<ConstellationTab>('characters')
const query = ref('')
const selected = ref<string | null>(null)

watch(
  () => props.bookId,
  (id) => {
    guide.reset()
    query.value = ''
    selected.value = null
    void guide.load(id)
  },
  { immediate: true },
)

const payload = computed(() => guide.content.value?.guide ?? null)
const options = computed(() => (payload.value ? chapterOptions(payload.value) : []))
const pickerValue = computed<string>({
  get: () => (progress.value === null ? '' : String(progress.value)),
  set: (value) => {
    progress.value = value === '' ? null : value === 'all' ? 'all' : Number(value)
  },
})
const view = computed(() => (payload.value && progress.value !== null ? constellationAt(payload.value, progress.value) : null))
const characters = computed(() => (view.value?.characters ?? []).filter((character) => matchesName(character, query.value)))
const map = computed(() => (view.value ? constellationMap(view.value.characters, MAP_SIZE) : { nodes: [], edges: [] }))
const nodeByKey = computed(() => new Map(map.value.nodes.map((node) => [node.key, node])))
const selectedCharacter = computed(() => view.value?.characters.find((character) => character.key === selected.value) ?? null)

function tabLabel(value: ConstellationTab): string {
  return t(`book.detail.story.constellations.views.${value}`)
}

function kindLabel(kind: EntityView['kind']): string {
  return t(`book.detail.story.constellations.kinds.${kind}`)
}

function connectionLine(connection: Connection): string {
  return connectionText(connection)
}

function optionLabel(option: { title: string | null; number: number }): string {
  return chapterLabel(option)
}

function selectTab(value: ConstellationTab) {
  tab.value = value
}

function selectStar(key: string) {
  selected.value = selected.value === key ? null : key
}

function edgeWidth(weight: number): number {
  return Math.min(3, 0.75 + weight * 0.25)
}

function edgeEnd(key: string, axis: 'x' | 'y'): number {
  return nodeByKey.value.get(key)?.[axis] ?? 0
}
</script>

<template>
  <section class="space-y-4" data-testid="story-constellations">
    <div class="space-y-1">
      <h2 class="flex items-center gap-2 text-base font-semibold text-foreground">
        <Sparkles class="size-4 text-muted-foreground" aria-hidden="true" />
        {{ t('book.detail.story.constellations.title') }}
      </h2>
      <p class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.intro') }}</p>
    </div>

    <p v-if="guide.loading.value" class="flex items-center gap-2 text-[13px] text-muted-foreground" role="status">
      <Loader2 class="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {{ t('book.detail.story.constellations.loading') }}
    </p>
    <p v-else-if="guide.error.value" role="alert" class="text-[13px] text-destructive">{{ guide.error.value }}</p>
    <div
      v-else-if="guide.loaded.value && !payload"
      class="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground"
      data-testid="constellations-no-guide"
    >
      {{ t('book.detail.story.constellations.noGuide') }}
    </div>

    <template v-else-if="payload">
      <div class="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <label :for="pickerId" class="shrink-0 text-[13px] font-medium text-foreground">{{
          t('book.detail.story.constellations.progressLabel')
        }}</label>
        <Select :id="pickerId" v-model="pickerValue" class="sm:max-w-xs" data-testid="constellations-progress">
          <option value="">{{ t('book.detail.story.constellations.progressNone') }}</option>
          <option v-for="option in options" :key="option.s" :value="String(option.s)">{{ optionLabel(option) }}</option>
          <option value="all">{{ t('book.detail.story.constellations.progressAll') }}</option>
        </Select>
      </div>

      <p v-if="!view" class="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        {{ t('book.detail.story.constellations.pickFirst') }}
      </p>

      <template v-else>
        <div role="tablist" :aria-label="t('book.detail.story.constellations.views.label')" class="flex gap-1 rounded-lg bg-muted p-1">
          <button
            v-for="value in TABS"
            :key="value"
            type="button"
            role="tab"
            :aria-selected="tab === value"
            class="flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-[12px] font-medium transition-colors sm:px-3 sm:text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="tab === value ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
            :data-testid="`constellations-tab-${value}`"
            @click="selectTab(value)"
          >
            {{ tabLabel(value) }}
          </button>
        </div>

        <div v-if="tab === 'characters'" class="space-y-3">
          <div class="relative">
            <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              v-model="query"
              type="search"
              class="ps-9"
              :placeholder="t('book.detail.story.constellations.search')"
              :aria-label="t('book.detail.story.constellations.search')"
            />
          </div>
          <p v-if="view.characters.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.nobodyYet') }}</p>
          <p v-else-if="characters.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.noMatch') }}</p>
          <ul class="grid gap-2.5 md:grid-cols-2">
            <li
              v-for="character in characters"
              :key="character.key"
              class="rounded-xl border border-border bg-card px-3.5 py-3"
              data-testid="constellations-character"
            >
              <p class="text-sm font-semibold text-foreground">{{ character.name }}</p>
              <p v-if="character.aliases.length > 0" class="text-[12px] text-muted-foreground">
                {{ t('book.detail.story.constellations.alsoCalled', { names: character.aliases.join(', ') }) }}
              </p>
              <p v-if="character.note" class="mt-1.5 text-[14px] leading-snug text-foreground">{{ character.note }}</p>
              <ul v-if="character.connections.length > 0" class="mt-2 flex flex-wrap gap-1.5">
                <li
                  v-for="connection in character.connections"
                  :key="connection.key"
                  class="rounded-full bg-muted px-2.5 py-0.5 text-[12px] text-foreground"
                >
                  {{ connectionLine(connection) }}
                </li>
              </ul>
            </li>
          </ul>
        </div>

        <div v-else-if="tab === 'map'" class="space-y-3">
          <p v-if="map.nodes.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.mapEmpty') }}</p>
          <template v-else>
            <p class="text-[12px] text-muted-foreground">{{ t('book.detail.story.constellations.mapHint') }}</p>
            <div class="overflow-hidden rounded-xl border border-border bg-[color-mix(in_oklch,var(--foreground)_92%,var(--primary))]">
              <svg
                :viewBox="`0 0 ${MAP_SIZE.width} ${MAP_SIZE.height}`"
                class="block h-auto w-full"
                role="img"
                :aria-label="t('book.detail.story.constellations.views.map')"
              >
                <line
                  v-for="edge in map.edges"
                  :key="edge.key"
                  :x1="edgeEnd(edge.from, 'x')"
                  :y1="edgeEnd(edge.from, 'y')"
                  :x2="edgeEnd(edge.to, 'x')"
                  :y2="edgeEnd(edge.to, 'y')"
                  class="stroke-background/40"
                  :stroke-width="edgeWidth(edge.weight)"
                  :class="selected && (edge.from === selected || edge.to === selected) ? 'stroke-primary' : ''"
                />
                <g
                  v-for="node in map.nodes"
                  :key="node.key"
                  class="group cursor-pointer outline-none"
                  role="button"
                  tabindex="0"
                  :aria-label="node.name"
                  :aria-pressed="selected === node.key"
                  @click="selectStar(node.key)"
                  @keydown.enter="selectStar(node.key)"
                >
                  <circle :cx="node.x" :cy="node.y" :r="node.r + 6" class="fill-primary/20" />
                  <circle
                    :cx="node.x"
                    :cy="node.y"
                    :r="node.r + 10"
                    class="fill-none stroke-ring stroke-2 opacity-0 group-focus-visible:opacity-100"
                  />
                  <circle :cx="node.x" :cy="node.y" :r="node.r" :class="selected === node.key ? 'fill-primary' : 'fill-background'" />
                  <text :x="node.x" :y="node.y + node.r + 14" text-anchor="middle" class="fill-background text-[12px] font-medium">
                    {{ node.name }}
                  </text>
                </g>
              </svg>
            </div>
            <div v-if="selectedCharacter" class="rounded-xl border border-border bg-card px-3.5 py-3" data-testid="constellations-selected">
              <p class="text-sm font-semibold text-foreground">{{ selectedCharacter.name }}</p>
              <p v-if="selectedCharacter.note" class="mt-1 text-[14px] leading-snug text-foreground">{{ selectedCharacter.note }}</p>
              <ul class="mt-2 flex flex-wrap gap-1.5">
                <li
                  v-for="connection in selectedCharacter.connections"
                  :key="connection.key"
                  class="rounded-full bg-muted px-2.5 py-0.5 text-[12px] text-foreground"
                >
                  {{ connectionLine(connection) }}
                </li>
              </ul>
            </div>
          </template>
        </div>

        <div v-else-if="tab === 'chapters'">
          <p v-if="view.chapters.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.noChaptersYet') }}</p>
          <ol v-else class="space-y-2.5 border-s border-border ps-3.5">
            <li v-for="chapter in view.chapters" :key="chapter.key">
              <p class="text-[12px] font-semibold text-muted-foreground">{{ optionLabel(chapter) }}</p>
              <p class="text-[14px] leading-snug text-foreground">{{ chapter.text }}</p>
            </li>
          </ol>
        </div>

        <div v-else class="space-y-4">
          <p v-if="view.others.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.constellations.nothingElse') }}</p>
          <div v-for="group in view.others" :key="group.kind">
            <h3 class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ kindLabel(group.kind) }}</h3>
            <ul class="mt-1.5 grid gap-2 md:grid-cols-2">
              <li v-for="entity in group.entities" :key="entity.key" class="rounded-lg border border-border bg-card px-3 py-2">
                <p class="text-sm font-medium text-foreground">{{ entity.name }}</p>
                <p v-if="entity.note" class="text-[13px] leading-snug text-muted-foreground">{{ entity.note }}</p>
                <ul v-if="entity.connections.length > 0" class="mt-1.5 flex flex-wrap gap-1.5">
                  <li
                    v-for="connection in entity.connections"
                    :key="connection.key"
                    class="rounded-full bg-muted px-2 py-0.5 text-[12px] text-foreground"
                  >
                    {{ connectionLine(connection) }}
                  </li>
                </ul>
              </li>
            </ul>
          </div>
        </div>
      </template>
    </template>
  </section>
</template>
