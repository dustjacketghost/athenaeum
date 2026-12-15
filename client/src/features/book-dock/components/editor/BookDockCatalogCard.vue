<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Lock, LockOpen, Star, X } from '@lucide/vue'
import { IDENTIFIER_INPUT_KIND_BY_FIELD, isKnownMetadataProviderKey, type MetadataProviderInfo } from '@bookorbit/types'
import IdentifierInput from '@/components/ui/IdentifierInput.vue'
import InputWithSuggestions from '@/components/ui/InputWithSuggestions.vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { api } from '@/lib/api'
import { registerProviderAppearance } from '@/lib/provider-appearance'
import MetadataFieldLabel from '@/features/book/components/detail/tabs/MetadataFieldLabel.vue'
import AgeGroupPicker from '@/features/age-groups/components/AgeGroupPicker.vue'
import { useLanguageSearch } from '@/features/book/composables/useMetadataFieldSearch'
import { RATING_STARS, getRatingStarClass } from '@/features/book/lib/rating-stars'
import { filterProviderIdFields, type ProviderIdFormField } from '@/features/book/lib/provider-id-fields'
import { formatCommunityRatingLine } from '@/features/book/lib/community-rating'
import { injectBookDockEditor } from '../../composables/useBookDockEditor'
import { NUMBER_CONTROL_CLASS, controlClass } from './field-classes'

const props = defineProps<{ isAudiobook: boolean }>()

const { t } = useI18n()
const editor = injectBookDockEditor()
const { form, base, isLocked, toggleLock } = editor
const { search: searchLanguage } = useLanguageSearch()

const providers = ref<MetadataProviderInfo[] | null>(null)
const providerIdFields = computed(() => filterProviderIdFields(providers.value))
/** One row per registered external provider, plus any id the file holds from one removed since. */
const externalProviderRows = computed(() => {
  const rows = new Map<string, { key: string; label: string; registered: boolean }>()
  for (const provider of providers.value ?? []) {
    if (provider.source === 'external' && !isKnownMetadataProviderKey(provider.key)) {
      rows.set(provider.key, { key: provider.key, label: provider.label, registered: true })
    }
  }
  for (const key of Object.keys(form.externalProviderIds)) if (!rows.has(key)) rows.set(key, { key, label: key, registered: false })
  return [...rows.values()]
})
const filledProviderIds = computed(() => {
  const filled = providerIdFields.value.filter(({ field }) => form.providerIds[field].trim() !== '').length
  const filledExternal = externalProviderRows.value.filter((row) => (form.externalProviderIds[row.key] ?? '').trim() !== '').length
  return `${filled + filledExternal}/${providerIdFields.value.length + externalProviderRows.value.length}`
})
const communityRatingLines = computed(() =>
  (base.value.communityRatings ?? []).map((rating) =>
    formatCommunityRatingLine({ ...rating, ratingCount: rating.ratingCount ?? null, updatedAt: null }, providers.value ?? []),
  ),
)

onMounted(async () => {
  try {
    const res = await api('/api/v1/metadata-fetch/providers')
    if (!res.ok) return
    const list = (await res.json()) as MetadataProviderInfo[]
    registerProviderAppearance(list)
    providers.value = list
  } catch {
    // Every id field stays visible when the list cannot be loaded.
  }
})

function readInt(event: Event): number | null {
  const value = (event.target as HTMLInputElement).value
  if (value === '') return null
  const n = parseInt(value, 10)
  return Number.isNaN(n) ? null : n
}

function handlePublishedDateInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  form.publishedDate = value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) form.publishedYear = Number(value.slice(0, 4))
}

function handlePublishedYearInput(event: Event) {
  form.publishedYear = readInt(event)
  form.publishedDate = ''
}

function handlePageCountInput(event: Event) {
  form.pageCount = readInt(event)
}

function handleFirstPublishedInput(event: Event) {
  form.originalPublishedYear = readInt(event)
}

function handleDurationInput(event: Event) {
  form.durationSeconds = readInt(event)
}

function handleAbridgedChange(event: Event) {
  form.abridged = (event.target as HTMLInputElement).checked
}

function handleExplicitChange(event: Event) {
  form.explicit = (event.target as HTMLInputElement).checked
}

const hoverRating = ref<number | null>(null)
const displayRating = computed(() => hoverRating.value ?? form.rating)

function setRating(star: number) {
  form.rating = form.rating === star ? null : star
}

function setHoverRating(star: number) {
  hoverRating.value = star
}

function clearHoverRating() {
  hoverRating.value = null
}

function clearRating() {
  form.rating = null
}

function setProviderId(field: ProviderIdFormField, value: string) {
  form.providerIds[field] = value
}

function setExternalProviderId(key: string, event: Event) {
  form.externalProviderIds = { ...form.externalProviderIds, [key]: (event.target as HTMLInputElement).value }
}

function clearExternalProviderId(key: string) {
  const rest = { ...form.externalProviderIds }
  delete rest[key]
  form.externalProviderIds = rest
}
</script>

<template>
  <section class="@container/catalog flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="book-dock-catalog-card">
    <header class="flex h-7 flex-none items-center border-b border-border px-2.5">
      <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('book.detail.editMetadata.catalogCard') }}</h3>
    </header>
    <div class="flex flex-1 flex-col gap-2.5 p-2.5">
      <div class="grid grid-cols-2 gap-2.5">
        <MetadataFieldLabel
          class="col-span-2"
          :label="t('book.detail.editMetadata.languageLabel')"
          field="language"
          :locked="isLocked('language')"
          @toggle="toggleLock"
        >
          <InputWithSuggestions
            v-model="form.language"
            :search-fn="searchLanguage"
            :disabled="isLocked('language')"
            :maxlength="10"
            :class="controlClass(!form.language)"
          />
        </MetadataFieldLabel>

        <div class="col-span-2 space-y-1">
          <span class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{{
            t('book.detail.editMetadata.explicitLabel')
          }}</span>
          <label class="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 sm:h-8">
            <input
              :checked="form.explicit === true"
              type="checkbox"
              class="size-4 rounded-xs border-input accent-primary"
              data-testid="book-dock-explicit"
              @change="handleExplicitChange"
            />
            <span class="text-sm">{{ t('book.detail.editMetadata.explicitLabel') }}</span>
          </label>
        </div>

        <div class="col-span-2 space-y-1">
          <span class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{{ t('ageGroups.label') }}</span>
          <AgeGroupPicker v-model="form.ageGroupId" />
        </div>

        <MetadataFieldLabel :label="t('bookDock.field.publishedDate')" field="publishedYear" :locked="isLocked('publishedYear')" @toggle="toggleLock">
          <input
            :value="form.publishedDate"
            type="date"
            :class="controlClass(!form.publishedDate)"
            :disabled="isLocked('publishedYear')"
            @input="handlePublishedDateInput"
          />
        </MetadataFieldLabel>

        <MetadataFieldLabel
          :label="t('book.detail.editMetadata.yearLabel')"
          field="publishedYear"
          :locked="isLocked('publishedYear')"
          @toggle="toggleLock"
        >
          <input
            :value="form.publishedYear ?? ''"
            type="number"
            min="1000"
            max="2200"
            :class="[controlClass(form.publishedYear === null), NUMBER_CONTROL_CLASS]"
            :disabled="isLocked('publishedYear')"
            @input="handlePublishedYearInput"
          />
        </MetadataFieldLabel>

        <MetadataFieldLabel
          :label="t('book.detail.editMetadata.pageCountLabel')"
          field="pageCount"
          :locked="isLocked('pageCount')"
          @toggle="toggleLock"
        >
          <input
            :value="form.pageCount ?? ''"
            type="number"
            min="1"
            :class="[controlClass(form.pageCount === null), NUMBER_CONTROL_CLASS]"
            :disabled="isLocked('pageCount')"
            data-testid="book-dock-page-count"
            @input="handlePageCountInput"
          />
        </MetadataFieldLabel>

        <MetadataFieldLabel
          :label="t('book.detail.editMetadata.firstPublishedLabel')"
          field="originalPublishedYear"
          :locked="isLocked('originalPublishedYear')"
          @toggle="toggleLock"
        >
          <input
            :value="form.originalPublishedYear ?? ''"
            type="number"
            min="1000"
            max="2200"
            :class="[controlClass(form.originalPublishedYear === null), NUMBER_CONTROL_CLASS]"
            :disabled="isLocked('originalPublishedYear')"
            @input="handleFirstPublishedInput"
          />
        </MetadataFieldLabel>

        <MetadataFieldLabel :label="t('book.detail.editMetadata.isbn13Label')" field="isbn13" :locked="isLocked('isbn13')" @toggle="toggleLock">
          <IdentifierInput v-model="form.isbn13" kind="isbn" :class="controlClass(!form.isbn13, true)" :disabled="isLocked('isbn13')" />
        </MetadataFieldLabel>

        <MetadataFieldLabel :label="t('book.detail.editMetadata.isbn10Label')" field="isbn10" :locked="isLocked('isbn10')" @toggle="toggleLock">
          <IdentifierInput v-model="form.isbn10" kind="isbn" :class="controlClass(!form.isbn10, true)" :disabled="isLocked('isbn10')" />
        </MetadataFieldLabel>

        <template v-if="props.isAudiobook">
          <MetadataFieldLabel
            :label="t('book.detail.editMetadata.durationLabel')"
            field="durationSeconds"
            :locked="isLocked('durationSeconds')"
            @toggle="toggleLock"
          >
            <input
              :value="form.durationSeconds ?? ''"
              type="number"
              min="1"
              :class="[controlClass(form.durationSeconds === null), NUMBER_CONTROL_CLASS]"
              :disabled="isLocked('durationSeconds')"
              @input="handleDurationInput"
            />
          </MetadataFieldLabel>

          <MetadataFieldLabel
            :label="t('book.detail.editMetadata.abridgedLabel')"
            field="abridged"
            :locked="isLocked('abridged')"
            @toggle="toggleLock"
          >
            <span
              class="flex h-10 items-center rounded-lg border border-input bg-background px-3 pr-11 sm:h-8"
              :class="isLocked('abridged') ? 'cursor-not-allowed opacity-50' : ''"
            >
              <input
                :checked="form.abridged === true"
                type="checkbox"
                class="size-4 accent-primary"
                :aria-label="t('book.detail.editMetadata.abridgedLabel')"
                :disabled="isLocked('abridged')"
                @change="handleAbridgedChange"
              />
            </span>
          </MetadataFieldLabel>
        </template>
      </div>

      <MetadataFieldLabel :label="t('book.detail.editMetadata.ratingLabel')" field="rating" :locked="isLocked('rating')" @toggle="toggleLock">
        <div
          class="flex h-10 items-center gap-1 rounded-lg border border-input bg-background px-3 pr-11 sm:h-8"
          :class="isLocked('rating') ? 'cursor-not-allowed opacity-50' : ''"
          data-testid="book-dock-rating"
          @mouseleave="clearHoverRating"
        >
          <Tooltip v-for="star in RATING_STARS" :key="star">
            <TooltipTrigger as-child>
              <button
                type="button"
                class="rounded-sm p-0.5 transition-transform hover:scale-110 disabled:pointer-events-none"
                :disabled="isLocked('rating')"
                :aria-label="t('book.detail.editMetadata.rateStar', { star })"
                @mouseenter="setHoverRating(star)"
                @click="setRating(star)"
              >
                <Star class="size-5 sm:size-4" :class="getRatingStarClass(star, displayRating)" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('book.detail.editMetadata.rateStar', { star }) }}</TooltipContent>
          </Tooltip>
          <button
            v-if="form.rating"
            type="button"
            class="ms-2 text-xs text-muted-foreground hover:text-foreground"
            :disabled="isLocked('rating')"
            @click="clearRating"
          >
            {{ t('book.detail.editMetadata.clear') }}
          </button>
        </div>
      </MetadataFieldLabel>

      <div v-if="providerIdFields.length > 0 || externalProviderRows.length > 0" class="space-y-1">
        <div class="flex items-center gap-2">
          <h4 class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{{ t('book.detail.editMetadata.providerIds') }}</h4>
          <span class="text-[10px] font-semibold text-muted-foreground">{{ filledProviderIds }}</span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-4">
          <div v-for="{ field, label } in providerIdFields" :key="field" class="flex items-center gap-2 border-b border-border/60 py-0.5">
            <label :for="`book-dock-provider-id-${field}`" class="w-24 shrink-0 truncate text-xs text-muted-foreground" :title="label">{{
              label
            }}</label>
            <IdentifierInput
              :id="`book-dock-provider-id-${field}`"
              :model-value="form.providerIds[field]"
              :kind="IDENTIFIER_INPUT_KIND_BY_FIELD[field]"
              :disabled="isLocked(field)"
              class="h-7 min-w-0 flex-1 bg-transparent font-mono text-xs outline-none disabled:opacity-50"
              @update:model-value="setProviderId(field, $event)"
            />
            <button
              type="button"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors"
              :class="
                isLocked(field)
                  ? 'border-primary/30 bg-primary/15 text-primary hover:bg-primary/25'
                  : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
              "
              :aria-label="
                isLocked(field)
                  ? t('book.detail.editMetadata.unlockField', { field: label })
                  : t('book.detail.editMetadata.lockField', { field: label })
              "
              @click="toggleLock(field)"
            >
              <Lock v-if="isLocked(field)" class="size-3" aria-hidden="true" />
              <LockOpen v-else class="size-3" aria-hidden="true" />
            </button>
          </div>
          <div v-for="row in externalProviderRows" :key="`external-${row.key}`" class="flex items-center gap-2 border-b border-border/60 py-0.5">
            <label
              :for="`book-dock-provider-id-external-${row.key}`"
              class="w-24 shrink-0 truncate text-xs text-muted-foreground"
              :title="row.registered ? row.label : t('book.detail.editMetadata.externalProviderUnavailable', { provider: row.label })"
              >{{ row.label }}</label
            >
            <input
              :id="`book-dock-provider-id-external-${row.key}`"
              :value="form.externalProviderIds[row.key] ?? ''"
              type="text"
              autocomplete="off"
              spellcheck="false"
              maxlength="512"
              :readonly="!row.registered"
              class="h-7 min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
              @input="setExternalProviderId(row.key, $event)"
            />
            <button
              v-if="!row.registered && form.externalProviderIds[row.key]"
              type="button"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              :aria-label="t('book.detail.editMetadata.clearExternalProviderId', { provider: row.label })"
              @click="clearExternalProviderId(row.key)"
            >
              <X class="size-3" aria-hidden="true" />
            </button>
            <span v-else class="size-6 shrink-0" aria-hidden="true" />
          </div>
        </div>
      </div>

      <div class="space-y-1">
        <span class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{{
          t('book.detail.editMetadata.communityRatingsLabel')
        }}</span>
        <div class="min-h-10 rounded-lg border border-input bg-background px-3 py-2 text-sm sm:min-h-8">
          <div v-if="communityRatingLines.length" class="flex flex-wrap gap-1.5">
            <span v-for="line in communityRatingLines" :key="line" class="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
              <Star class="size-3 text-primary" aria-hidden="true" />
              {{ line }}
            </span>
          </div>
          <span v-else class="text-sm text-muted-foreground">{{ t('book.detail.editMetadata.noProviderRatings') }}</span>
        </div>
      </div>
    </div>
  </section>
</template>
