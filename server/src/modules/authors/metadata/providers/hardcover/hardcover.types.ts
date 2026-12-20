export interface HardcoverAuthorImage {
  url?: string | null;
}

/** One author document from Hardcover's search index. */
export interface HardcoverAuthorSearchDocument {
  id?: string | number | null;
  name?: string | null;
  slug?: string | null;
  image?: HardcoverAuthorImage | null;
  books_count?: number | null;
}

export interface HardcoverAuthorSearchResponse {
  data?: {
    search?: {
      results?: { hits?: { document?: HardcoverAuthorSearchDocument | null }[] | null } | null;
    } | null;
  } | null;
  errors?: unknown;
}

export interface HardcoverAuthorRow {
  id?: number | null;
  name?: string | null;
  slug?: string | null;
  bio?: string | null;
  born_date?: string | null;
  born_year?: number | null;
  death_date?: string | null;
  death_year?: number | null;
  image?: HardcoverAuthorImage | null;
}

export interface HardcoverAuthorLookupResponse {
  data?: { authors?: HardcoverAuthorRow[] | null } | null;
  errors?: unknown;
}
