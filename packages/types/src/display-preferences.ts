export const CARD_OVERLAY_KEYS = [
  "progress-bar",
  "format",
  "rating",
  "read-status",
  "lock-status",
  "series-position",
  "story-guide",
  "scene-skip",
] as const;
export type CardOverlayKey = (typeof CARD_OVERLAY_KEYS)[number];

/**
 * How the file format overlay draws a book that has several formats. `primary` is one pill for the
 * format the card opens; the others fold every format into one badge. Fork: `icons` shows only a book, headphones
 * or comic icon per kind of format, and is used for single-format books too.
 */
export const FORMAT_BADGE_STYLES = ["primary", "bubble", "underline", "pips", "seal", "dots", "kinds", "icons"] as const;
export type FormatBadgeStyle = (typeof FORMAT_BADGE_STYLES)[number];

export const GRID_CARD_LABEL_FIELDS = ["hidden", "book-title", "series-title", "series-title-position", "author"] as const;
export type GridCardLabelField = (typeof GRID_CARD_LABEL_FIELDS)[number];

export const COVER_SIZE_SCOPES = ["per-view", "synced"] as const;
export type CoverSizeScope = (typeof COVER_SIZE_SCOPES)[number];

export const BOOK_VIEW_MODES = ["grid", "list", "table"] as const;
export type BookViewMode = (typeof BOOK_VIEW_MODES)[number];

export const AUTHOR_COVER_SHAPES = ["square", "circle"] as const;
export type AuthorCoverShape = (typeof AUTHOR_COVER_SHAPES)[number];

export const TABLE_DENSITIES = ["compact", "comfortable", "roomy"] as const;
export type TableDensity = (typeof TABLE_DENSITIES)[number];

export const BOOK_SPINE_OVERLAYS = ["off", "subtle", "strong"] as const;
export type BookSpineOverlay = (typeof BOOK_SPINE_OVERLAYS)[number];

export const BOOK_SHADOW_STRENGTHS = ["default", "strong"] as const;
export type BookShadowStrength = (typeof BOOK_SHADOW_STRENGTHS)[number];

export const BOOK_COVER_DISPLAY_MODES = ["blurred-fit", "fill-crop", "natural-bottom"] as const;
export type BookCoverDisplayMode = (typeof BOOK_COVER_DISPLAY_MODES)[number];

export const BOOK_DETAIL_COVER_TINTS = ["off", "single", "duotone"] as const;
export type BookDetailCoverTint = (typeof BOOK_DETAIL_COVER_TINTS)[number];

export const SERIES_CARD_COVER_MODES = ["stack", "mosaic", "first-volume", "latest-volume", "first-unread"] as const;
export type SeriesCardCoverMode = (typeof SERIES_CARD_COVER_MODES)[number];

export const CARD_INFO_MODES = ["hover-overlay", "below-cover", "off"] as const;
export type CardInfoMode = (typeof CARD_INFO_MODES)[number];

export const BOOK_CARD_PRIMARY_ACTIONS = ["read", "peek"] as const;
export type BookCardPrimaryAction = (typeof BOOK_CARD_PRIMARY_ACTIONS)[number];

export const BOOK_THUMBNAIL_CLICK_ACTION = ["reader", "details"] as const;
export type BookThumbnailClickAction = (typeof BOOK_THUMBNAIL_CLICK_ACTION)[number];

/** Fork. Where a book's "Book Details" button goes: its details page, or straight to Edit Metadata. */
export const BOOK_DETAILS_BUTTON_ACTIONS = ["details", "edit-metadata"] as const;
export type BookDetailsButtonAction = (typeof BOOK_DETAILS_BUTTON_ACTIONS)[number];

/**
 * Fork. Which cover every book card shows: each book's own (`auto`), or always its audiobook or ebook cover, with the
 * placeholder in that shape when the book has none.
 */
export const COVER_STYLES = ["auto", "audio", "ebook"] as const;
export type CoverStyle = (typeof COVER_STYLES)[number];

/** Fork. How a book's Details page is laid out: today's page, the book spread, or the cinematic spread. */
export const BOOK_DETAILS_LAYOUTS = ["original", "spread", "cinematic"] as const;
export type BookDetailsLayout = (typeof BOOK_DETAILS_LAYOUTS)[number];
/**
 * Fork. How a book's metadata is edited: upstream's columns, one list of properties beside the description,
 * or in place on the Details page (book spread and cinematic Details layouts only).
 */
export const EDIT_METADATA_LAYOUTS = ["original", "sheet", "details"] as const;
export type EditMetadataLayout = (typeof EDIT_METADATA_LAYOUTS)[number];

/** The artwork drawn for a book that has no cover. */
export const PLACEHOLDER_COVER_STYLES = [
  "bauhaus",
  "constructivist",
  "memphis",
  "clothbound",
  "poster",
  "aurora",
  "vista",
  "marbled",
  "paperback",
] as const;
export type PlaceholderCoverStyle = (typeof PLACEHOLDER_COVER_STYLES)[number];

export interface DisplayPreferences {
  portraitCoverSize: number;
  squareCoverSize: number;
  coverSizeScope: CoverSizeScope;
  gridGap: number;
  portraitGridGap: number;
  squareGridGap: number;
  viewMode: BookViewMode;
  cardOverlays: CardOverlayKey[];
  formatBadgeStyle: FormatBadgeStyle;
  showJumpRails: boolean;
  smartScopeFilterExpanded: boolean;
  authorCoverSize: number;
  authorCoverShape: AuthorCoverShape;
  authorRowDensity: TableDensity;
  /** Stand a book's cover in for a missing author portrait. Off: monogram instead. */
  authorCoverFallback: boolean;
  tableZebraStriping: boolean;
  tableDensity: TableDensity;
  bookSpineOverlay: BookSpineOverlay;
  showSpineOnComics: boolean;
  bookShadowStrength: BookShadowStrength;
  bookCoverDisplayMode: BookCoverDisplayMode;
  bookDetailCoverTint: BookDetailCoverTint;
  seriesCardCoverMode: SeriesCardCoverMode;
  gridCardPrimaryLabel: GridCardLabelField;
  gridCardSecondaryLabel: GridCardLabelField;
  cardInfoMode: CardInfoMode;
  bookCardPrimaryAction?: BookCardPrimaryAction;
  /**
   * @deprecated A card click always opens the book's details; reading has its own button on the card.
   * Still accepted so preferences saved by older clients validate. Clients no longer send or read it.
   */
  thumbnailClickAction?: BookThumbnailClickAction;
  /** Jumping to a highlight opens the book in Peek mode, leaving progress and read status untouched. */
  openHighlightsInPeek: boolean;
  /** Fork. Optional so a row stored before it existed still parses; absent means "details". */
  bookDetailsButtonAction?: BookDetailsButtonAction;
  /** Fork. Optional so a row stored before it existed still parses; absent means "auto". */
  coverStyle?: CoverStyle;
  placeholderCoverStyle: PlaceholderCoverStyle;
  /** Fork. Optional so a row stored before it existed still parses; absent means hidden. */
  showBackupFiles?: boolean;
  /** Fork. Optional so a row stored before it existed still parses; absent means "original". */
  bookDetailsLayout?: BookDetailsLayout;
  editMetadataLayout?: EditMetadataLayout;
}
