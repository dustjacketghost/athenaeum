import { inject, provide, reactive, type InjectionKey, type MaybeRef } from 'vue'
import type {
  BookCommunityRating,
  BookDetail,
  BookDetailReadAloudSyncDeferral,
  BookReadingSessionStats,
  CawpileRating,
  CoverMedium,
  CustomMetadataBookValue,
  KoreaderResetHeldDevice,
  MetadataScoreWeights,
  ReadStatus,
  SaveCawpileRequest,
  SeriesKind,
} from '@bookorbit/types'
import type { AgeGroupBadgeMode } from '@/features/age-groups/composables/useAgeGroupDisplay'
import type { BookFormatEntry } from '@/features/book/lib/book-formats'
import type { EditionEntry } from '@/features/book/lib/book-editions'
import type { BookProviderLink } from '@/features/book/lib/provider-links'
import type { EditionProgress } from '@/features/book/components/detail/details/BookEditionsCard.vue'

type BookFile = BookDetail['files'][number]

export type LayoutSeriesLink = { key: string; seriesId: number | null; kind?: SeriesKind; label: string }

export type LayoutRatingBadge = {
  key: string
  label: string
  fallback: string
  iconUrl: string | null
  url: string | null
  score: string
  tooltip: string
}

type DiscoverRowHandle = { showEditions: () => unknown } | null

/**
 * Fork. Everything the book spread and cinematic Details layouts read from DetailsTab. DetailsTab keeps
 * the state, the saves and the dialogs, so both layouts and the original page behave the same.
 */
export interface BookDetailsLayoutContext {
  book: BookDetail & BookDetailReadAloudSyncDeferral
  authorLinks: BookDetail['authors']
  narratorLine: string | null
  seriesLinks: LayoutSeriesLink[]
  pendingSeries: NonNullable<BookDetail['pendingSeries']>
  handleChooseSeries: () => void

  showCoverStack: boolean
  isFaceAudio: boolean
  isPrimaryComic: boolean
  hasCover: boolean
  coverLoaded: boolean
  coverFailed: boolean
  canOpenCoverLightbox: boolean
  detailCoverAspectRatio: string
  coverSrc: string
  coverSeed: string
  coverPlaceholderTitle: string | null
  coverAuthors: string[]
  handleCoverClick: () => void
  handleCoverStackOpen: (medium: CoverMedium) => void
  handleCoverLoad: (ratio: number | null) => void
  handleCoverError: () => void
  openEditCover: () => void

  primaryFile: BookFile | null
  isPrimaryAudio: boolean
  hasMultipleFiles: boolean
  isMultiTrackAudio: boolean
  openableFiles: BookFile[]
  peekFiles: BookFile[]
  readMenuOpen: boolean
  openBook: () => void
  openBookFile: (file: BookFile) => void
  canDownload: boolean
  canSendEmail: boolean
  addToCollectionOpen: boolean
  handleSendFromMenu: () => void
  moreMenuOpen: boolean
  canEditMetadata: boolean
  canManageReadingState: boolean
  canMergeBook: boolean
  canLinkBook: boolean
  canUnlinkBook: boolean
  canMakeMainBook: boolean
  canDeleteBook: boolean
  linkPending: boolean
  handleOpenResetReadingState: () => void
  handleMoveFromMenu: () => void
  handleMergeFromMenu: () => void
  handleLinkFromMenu: () => void
  handleMakeMainFromMenu: () => void
  handleUnlinkFromMenu: () => void
  handleDeleteFromMenu: () => void
  resetHeldDevices: KoreaderResetHeldDevice[]
  releaseResetHold: (deviceId: string) => Promise<boolean>
  koboAnomaly: { label: string; tooltip: string } | null

  localRating: number | null
  isRatingLocked: boolean
  isSavingRating: boolean
  setRating: (rating: number | null) => void
  cawpileEnabled: boolean
  localCawpile: CawpileRating | null
  persistCawpile: (request: SaveCawpileRequest | null) => Promise<boolean>
  localReadStatus: ReadStatus | null
  readStatusOptions: ReadStatus[]
  handleSetReadStatus: (status: ReadStatus) => void
  heroProgress: number | null

  formatEntries: BookFormatEntry<BookFile>[]
  ageGroupBadgeMode: AgeGroupBadgeMode
  readAloudInvite: boolean
  readAloudSyncOnly: boolean
  handleCreateReadAloud: () => void
  showReadAloudSync: boolean
  readAloudSyncLoadState: 'loading' | 'failed' | null
  retryReadAloudSync: () => void
  readAloudSyncStatus: string
  offersReadAloudInSync: boolean
  offersSyncRebuild: boolean
  readAloudSyncOfferLabel: string
  readAloudSyncDescription: string
  readAloudSyncAudiobookNote: string | null
  readAloudSyncError: string | null
  readAloudSyncSaving: boolean
  readAloudSyncToggleLabel: string
  readAloudSyncChipAria: string
  readAloudSyncChipLabel: string
  readAloudSyncAligned: boolean
  readAloudSyncMuted: boolean
  readAloudSyncNeedsAttention: boolean
  readAloudSyncLoadMessage: string
  handleToggleReadAloudSync: () => void

  providerLinks: BookProviderLink[]
  communityRatingBadges: LayoutRatingBadge[]
  communityRatings: BookCommunityRating[]
  providerIconErrors: Record<string, boolean>

  canEditOwnEdition: boolean
  handleEditGenresAndTags: () => void

  safeDescription: string
  descriptionExpanded: boolean
  toggleDescription: () => void

  personalReviewOpen: boolean
  handlePersonalReviewOpenChange: (open: boolean) => void
  personalReviewEditor: HTMLTextAreaElement | null
  personalReviewEditButton: HTMLButtonElement | null
  personalNoteEditing: boolean
  personalNoteDraft: string
  personalNoteSaving: boolean
  personalNoteError: unknown
  personalNotePreview: string
  hasPersonalNote: boolean
  canSavePersonalNote: boolean
  canClearPersonalNoteDraft: boolean
  personalNoteCharCount: number
  personalNoteUpdatedLabel: string | null
  clearPersonalNoteDraft: () => void
  handleCancelPersonalReview: () => void
  handleEditPersonalReview: () => void
  savePersonalNote: () => Promise<void>

  readingStats: BookReadingSessionStats | null
  readingLogLoading: boolean
  savedReadingDates: { startedAt: string; finishedAt: string }
  todayDateInput: string
  saveReadingDates: (dates: { startedAt: string; finishedAt: string }) => Promise<string | null>

  publishedText: string | number
  showFirstPublished: boolean
  durationLabel: string
  editionLabel: string
  formatDate: (iso: string) => string
  formatAddedDateTime: (iso: string) => string
  editingAddedDate: boolean
  draftAddedDate: string
  savingAddedDate: boolean
  savingReadingDates: boolean
  addedDateError: string | null
  canSaveAddedDate: boolean
  addedDateInput: HTMLInputElement | null
  addedDateEditButton: HTMLButtonElement | null
  startEditingAddedDate: () => void
  saveAddedDate: () => Promise<void>
  cancelAddedDateEdit: () => void
  clearAddedDateError: () => void
  scoreBreakdownOpen: boolean
  scoreWeights: MetadataScoreWeights
  scoreWeightsLoaded: boolean
  handleEditMetadataFromScore: () => void
  handleScoreRescored: (score: number) => void
  filledCustomMetadata: CustomMetadataBookValue[]
  formatCustomMetadataValue: (field: CustomMetadataBookValue) => string

  editions: EditionEntry[]
  handleShowAllEditions: () => void
  editionProgress: EditionProgress[]
  resettingFileIds: number[]
  handleEditionReset: (key: string) => void
  handleStorygraphRatingChanged: () => void

  discoverRow: DiscoverRowHandle
  supportsDiscovery: boolean
  canChangeMainEdition: boolean
  removableEditionIds: number[]
  handleMakeMainEdition: (bookId: number) => void
  handleRemoveEdition: (bookId: number) => void
}

export type BookDetailsLayoutSources = { [K in keyof BookDetailsLayoutContext]: MaybeRef<BookDetailsLayoutContext[K]> }

const BOOK_DETAILS_LAYOUT_KEY: InjectionKey<BookDetailsLayoutContext> = Symbol('bookDetailsLayout')

/** Refs passed in stay live: reading a field reads the ref, and setting a writable one sets it. */
export function provideBookDetailsLayout(sources: BookDetailsLayoutSources): void {
  provide(BOOK_DETAILS_LAYOUT_KEY, reactive(sources) as BookDetailsLayoutContext)
}

export function useBookDetailsLayout(): BookDetailsLayoutContext {
  const context = inject(BOOK_DETAILS_LAYOUT_KEY)
  if (!context) throw new Error('useBookDetailsLayout needs DetailsTab')
  return context
}
