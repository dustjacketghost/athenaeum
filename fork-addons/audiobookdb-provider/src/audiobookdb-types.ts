/**
 * The parts of AudiobookDB's answers this add-on reads. Every field is optional because the API
 * omits empty relations, and anonymous callers get fewer fields than keyed ones.
 */
export interface AbdbNamed {
  id?: string | null;
  name?: string | null;
  creditedName?: string | null;
}

export interface AbdbCredit {
  person?: AbdbNamed | null;
  role?: { name?: string | null } | null;
}

export interface AbdbImage {
  url?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface AbdbSeriesEntry {
  series?: { id?: string | null; title?: string | null } | null;
  position?: { status?: string | null; label?: string | null } | null;
}

export interface AbdbRelease {
  id?: string | null;
  book?: { id?: string | null } | null;
  people?: AbdbCredit[] | null;
  publisher?: AbdbNamed | null;
  publishers?: AbdbNamed[] | null;
  releaseDate?: string | null;
  language?: { name?: string | null } | null;
  disambiguation?: string | null;
  coverImage?: AbdbImage | null;
  image?: AbdbImage | null;
  images?: AbdbImage[] | null;
}

export interface AbdbBook {
  id?: string | null;
  title?: string | null;
  subtitle?: string | null;
  description?: string | null;
  people?: AbdbCredit[] | null;
  genres?: { title?: string | null; name?: string | null }[] | null;
  series?: AbdbSeriesEntry[] | null;
  coverImage?: AbdbImage | null;
  image?: AbdbImage | null;
  images?: AbdbImage[] | null;
  releases?: AbdbRelease[] | null;
}

export interface AbdbSearchHit {
  id?: string | null;
  title?: string | null;
}
