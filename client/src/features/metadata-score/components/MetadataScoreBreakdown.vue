<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Minus, X } from '@lucide/vue'
import type { BookDetail, BookMetadataScoreResponse, MetadataScoreWeights } from '@bookorbit/types'
import {
  METADATA_SCORE_FIELDS,
  METADATA_SCORE_GROUPS,
  audiobookChaptersApply,
  hasRealAudiobookChapters,
  isNumberedChapterTitle,
  isPositiveSeriesIndex,
  metadataScoreFromWeights,
  pageCountApplies,
  communityRatingApplies,
  narratorsApply,
  seriesFieldsApply,
  seriesTotalApplies,
  type MetadataScoreField,
  type MetadataScoreGroup,
} from '@bookorbit/types'
import { scoreFieldLabelKey } from '@/features/settings/metadata-score/lib/score-weights'
import { api } from '@/lib/api'

const props = defineProps<{
  book: BookDetail
  weights: MetadataScoreWeights
  /** Already on the Edit Metadata page: the missing count is shown as text instead of a link there. */
  inEditor?: boolean
  /** Fork. May save the book's score again when the rows here add up to something else. Needs edit access and the server's weights. */
  canRescore?: boolean
}>()

const emit = defineEmits<{
  editMetadata: []
  rescored: [score: number]
}>()

const { t } = useI18n()

function handleEditMetadata() {
  emit('editMetadata')
}

function isFieldFilled(field: MetadataScoreField): boolean {
  const b = props.book
  switch (field) {
    case 'title':
      return !!b.title?.trim()
    case 'subtitle':
      return !!b.subtitle?.trim()
    case 'description':
      return !!b.description?.trim()
    case 'coverSource':
      return b.coverSource != null
    case 'authors':
      return b.authors.length > 0
    case 'genres':
      return b.genres.length > 0
    case 'tags':
      return b.tags.length > 0
    case 'ageGroup':
      return b.ageGroupId != null
    case 'narrators':
      return (b.audioMetadata?.narrators ?? []).length > 0
    case 'isbn13':
      return !!b.isbn13?.trim()
    case 'isbn10':
      return !!b.isbn10?.trim()
    case 'publisher':
      return !!b.publisher?.trim()
    case 'publishedYear':
      return b.publishedYear != null && b.publishedYear > 0
    case 'editionName':
      return !!b.editionName?.trim()
    case 'originalPublishedYear':
      return b.originalPublishedYear != null && b.originalPublishedYear > 0
    case 'language':
      return !!b.language?.trim()
    case 'pageCount':
      return b.pageCount != null && b.pageCount > 0
    case 'rating':
      return (b.communityRatings ?? []).some((entry) => entry.rating > 0)
    case 'seriesName':
      return !!b.seriesName?.trim()
    case 'seriesIndex':
      return b.seriesIndex != null && isPositiveSeriesIndex(b.seriesIndex)
    case 'seriesTotal':
      return (mainSeries.value?.expectedBookCount ?? 0) > 0
    case 'googleBooksId':
      return !!b.providerIds.google?.trim()
    case 'goodreadsId':
      return !!b.providerIds.goodreads?.trim()
    case 'amazonId':
      return !!b.providerIds.amazon?.trim()
    case 'hardcoverId':
      return !!b.providerIds.hardcover?.trim()
    case 'openLibraryId':
      return !!b.providerIds.openLibrary?.trim()
    case 'itunesId':
      return !!b.providerIds.itunes?.trim()
    case 'koboId':
      return !!b.providerIds.kobo?.trim()
    case 'aladinId':
      return !!b.providerIds.aladin?.trim()
    case 'audiobookChapters': {
      const chapters = b.audioMetadata?.chapters ?? []
      return hasRealAudiobookChapters(
        chapters.length,
        chapters.filter((chapter) => isNumberedChapterTitle(chapter.title)).length,
        b.audioMetadata?.chaptersSource,
      )
    }
    default:
      return false
  }
}

type SkipReason = 'noRatingsYet' | 'audioOnly' | 'noAudiobook' | 'noM4b' | 'noSeries' | 'magazine'

/** Fork. The book's main series, the one the server scores. None while the main series waits for a pick. */
const mainSeries = computed(() => {
  if (props.book.seriesId == null) return null
  return (props.book.seriesMemberships ?? []).find((membership) => membership.seriesId === props.book.seriesId) ?? null
})

type FieldEntry = {
  field: MetadataScoreField
  label: string
  weight: number
  filled: boolean
  /** Fork. Set when the field does not count for this book, as on the server; the row is still listed, dimmed. */
  skipped: SkipReason | null
}

type GroupEntry = {
  group: MetadataScoreGroup
  label: string
  fields: FieldEntry[]
}

/** Fork. Why a field is left out of this book's score, denominator included, mirroring each rule's `applies` on the server. */
function skipReason(field: MetadataScoreField): SkipReason | null {
  const b = props.book
  if (field === 'audiobookChapters' && !audiobookChaptersApply(b.files.map((file) => file.format))) return 'noM4b'
  if (field === 'pageCount' && !pageCountApplies(b.files)) return 'audioOnly'
  if (field === 'rating' && !communityRatingApplies(b.communityRatings ?? [])) return 'noRatingsYet'
  if (field === 'narrators' && !narratorsApply(b.files)) return 'noAudiobook'
  if ((field === 'seriesName' || field === 'seriesIndex' || field === 'seriesTotal') && !seriesFieldsApply(b.seriesName)) return 'noSeries'
  if (field === 'seriesTotal' && !seriesTotalApplies(b.seriesName, mainSeries.value?.kind)) return 'magazine'
  return null
}

const groups = computed<GroupEntry[]>(() => {
  const map = new Map<MetadataScoreGroup, FieldEntry[]>()

  for (const [field, meta] of Object.entries(METADATA_SCORE_FIELDS) as [MetadataScoreField, (typeof METADATA_SCORE_FIELDS)[MetadataScoreField]][]) {
    const weight = props.weights[field]
    if (weight === 0) continue
    const skipped = skipReason(field)
    const entry: FieldEntry = { field, label: t(scoreFieldLabelKey(field)), weight, filled: skipped === null && isFieldFilled(field), skipped }
    const list = map.get(meta.group) ?? []
    list.push(entry)
    map.set(meta.group, list)
  }

  return METADATA_SCORE_GROUPS.filter((g) => map.has(g)).map((g) => ({
    group: g,
    label: t(`settings.admin.scoreWeights.groups.${g}`),
    fields: map.get(g)!,
  }))
})

const scoredFields = computed(() => groups.value.flatMap((g) => g.fields).filter((f) => f.skipped === null))
const missingCount = computed(() => scoredFields.value.filter((f) => !f.filled).length)

const liveScore = computed(() => {
  const fields = scoredFields.value
  const total = fields.reduce((sum, f) => sum + f.weight, 0)
  const earned = fields.reduce((sum, f) => (f.filled ? sum + f.weight : sum), 0)
  return metadataScoreFromWeights(earned, total)
})

// Fork. A saved score only changes when the book is scored again, so it can fall behind its own rows (a rating site
// answering later, a rule change). Once per opening, the book is scored again so the badge and the rows agree.
const rescoreAsked = ref(false)

async function rescoreIfOutOfDate() {
  if (!props.canRescore || rescoreAsked.value || props.book.metadataScore == null || liveScore.value === props.book.metadataScore) return
  rescoreAsked.value = true
  try {
    const res = await api(`/api/v1/books/${props.book.id}/metadata-score`, { method: 'POST' })
    if (!res.ok) return
    const body = (await res.json()) as BookMetadataScoreResponse
    if (body.metadataScore != null && body.metadataScore !== props.book.metadataScore) emit('rescored', body.metadataScore)
  } catch {
    // The saved score stays as it was; nothing here depends on it.
  }
}

watch([liveScore, () => props.canRescore], rescoreIfOutOfDate, { immediate: true })
</script>

<template>
  <div class="space-y-4 py-1">
    <div v-for="group in groups" :key="group.group">
      <p class="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{{ group.label }}</p>
      <div class="space-y-1">
        <div
          v-for="entry in group.fields"
          :key="entry.field"
          class="flex items-center justify-between gap-2 text-sm"
          :data-state="entry.skipped ? 'skipped' : entry.filled ? 'filled' : 'missing'"
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <Minus v-if="entry.skipped" class="size-3.5 text-muted-foreground shrink-0" />
            <Check v-else-if="entry.filled" class="size-3.5 text-green-500 shrink-0" />
            <X v-else class="size-3.5 text-destructive shrink-0" />
            <span :class="entry.skipped ? 'text-muted-foreground' : 'text-foreground'">{{ entry.label }}</span>
          </div>
          <span v-if="entry.skipped" class="text-xs text-muted-foreground shrink-0 text-end">{{
            t(`metadataScore.notCounted.${entry.skipped}`)
          }}</span>
          <span v-else class="text-xs text-muted-foreground shrink-0">{{ entry.weight }}</span>
        </div>
      </div>
    </div>
    <div v-if="missingCount > 0" class="pt-1 border-t border-border/50">
      <p v-if="inEditor" class="text-xs text-muted-foreground">{{ t('metadataScore.missingFields', { count: missingCount }) }}</p>
      <button v-else type="button" class="text-xs text-primary hover:underline" @click="handleEditMetadata">
        {{ t('metadataScore.missingFields', { count: missingCount }) }}
      </button>
    </div>
  </div>
</template>
