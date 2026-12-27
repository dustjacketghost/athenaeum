import { inject, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import type { BookDetail, BookIsbnCandidate, BookMetadataLockField, CoverMedium } from '@bookorbit/types'
import type { EditableSeriesMembership, useMetadataEditor } from '../../../../composables/useMetadataEditor'
import type { useAuthorAliasHints } from '../../../../composables/useAuthorAliasHints'
import type { useBookExplicit } from '@/features/book/composables/useBookExplicit'
import type { useBookAgeGroup } from '@/features/age-groups/composables/useBookAgeGroup'
import type { ProviderIdField } from '@/features/book/lib/provider-id-fields'

/**
 * Fork. Everything the Property sheet layout of Edit Metadata reads or calls. EditMetadataTab owns the
 * form, locks and saving and provides this, so both layouts edit the same draft with the same rules.
 */

type Search = (q: string) => Promise<string[]>
type ReadonlyRef<T> = Readonly<Ref<T>> | ComputedRef<T>

export type ComicListField =
  'comicPencillers' | 'comicInkers' | 'comicColorists' | 'comicLetterers' | 'comicTeams' | 'comicLocations' | 'comicCoverArtists' | 'comicCharacters'

export interface ExternalProviderIdRow {
  key: string
  label: string
  registered: boolean
}

export interface EditMetadataSheetContext {
  book: ReadonlyRef<BookDetail>
  form: ReturnType<typeof useMetadataEditor>['form']
  saving: ReturnType<typeof useMetadataEditor>['saving']
  sortTitle: ReturnType<typeof useMetadataEditor>['sortTitle']
  supportsSortTitle: ReturnType<typeof useMetadataEditor>['supportsSortTitle']
  editSortTitle: (event: Event) => void
  resetSortTitle: () => void
  sortTitleSourceLabel: ReadonlyRef<string>
  formDisabled: ReadonlyRef<boolean>
  lockedFields: ReadonlyRef<readonly BookMetadataLockField[]>
  isLocked: (field: BookMetadataLockField) => boolean
  isUpdatingLock: (field: BookMetadataLockField) => boolean
  handleLockToggle: (field: BookMetadataLockField) => void
  isSeriesLocked: ReadonlyRef<boolean>
  handleSeriesLockToggle: () => void
  handleSeriesMembershipsUpdate: (memberships: EditableSeriesMembership[]) => void
  handleDescriptionLockToggle: () => void
  handleCoverChanged: (medium: CoverMedium | null) => void
  handleCoverLockToggle: (field: 'cover' | 'audioCover') => void
  setCoverPanel: (panel: unknown) => void

  includeNarrators: ReadonlyRef<boolean>
  includeAudioMetadata: ReadonlyRef<boolean>
  isIssue: ReadonlyRef<boolean>
  showComicDetails: ReadonlyRef<boolean>

  searchAuthors: Search
  searchNarrators: Search
  searchSeriesName: Search
  searchPublisher: Search
  searchLanguage: Search
  searchGenres: ReadonlyRef<Search>
  searchTags: ReadonlyRef<Search>
  searchComicMetadata: Search
  acceptGenre: (raw: string) => string | null
  acceptTag: (raw: string) => string | null
  genresRestricted: ReadonlyRef<boolean>
  tagsRestricted: ReadonlyRef<boolean>
  authorAliasHints: ReturnType<typeof useAuthorAliasHints>['hints']
  applyAuthorAliasHint: ReturnType<typeof useAuthorAliasHints>['applyHint']

  explicitDraft: ReturnType<typeof useBookExplicit>['draft']
  explicitInfo: ReturnType<typeof useBookExplicit>['info']
  explicitSaving: ReturnType<typeof useBookExplicit>['saving']
  explicitLoadFailed: ReturnType<typeof useBookExplicit>['loadFailed']
  handleExplicitRetry: () => void
  ageGroupDraft: ReturnType<typeof useBookAgeGroup>['draft']
  ageGroupSaving: ReturnType<typeof useBookAgeGroup>['saving']

  issueDateTurn: ReadonlyRef<number>
  handleIssueDateInvalid: (invalid: boolean) => void
  setPublishedDateField: (e: Event) => void
  handlePublishedYearInput: (e: Event) => void
  handleOriginalPublishedYearInput: (e: Event) => void
  handlePageCountInput: (e: Event) => void
  handleDurationSecondsInput: (e: Event) => void
  isbnPickerDisabled: ReadonlyRef<boolean>
  handleIsbnCandidateSelect: (candidate: BookIsbnCandidate) => void

  visibleProviderIdFields: ReadonlyRef<ProviderIdField[]>
  externalProviderIdRows: ReadonlyRef<ExternalProviderIdRow[]>
  filledProviderIdSummary: ReadonlyRef<string>
  clearExternalProviderId: (key: string) => void
  communityRatingLines: ReadonlyRef<string[]>

  comicCreditFields: ReadonlyRef<readonly { field: ComicListField; label: string }[]>
  comicWideFields: ReadonlyRef<readonly { field: ComicListField; label: string }[]>
}

export const EDIT_METADATA_SHEET: InjectionKey<EditMetadataSheetContext> = Symbol('editMetadataSheet')

export function useEditMetadataSheet(): EditMetadataSheetContext {
  const context = inject(EDIT_METADATA_SHEET)
  if (!context) throw new Error('EditMetadataSheet must be rendered inside EditMetadataTab')
  return context
}

/** Fork. The same context, or null outside an edit: the Details layouts draw values when null and fields when not. */
export function useEditMetadataSheetOptional(): EditMetadataSheetContext | null {
  return inject(EDIT_METADATA_SHEET, null)
}
