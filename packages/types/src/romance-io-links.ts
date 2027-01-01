import type { RomanceIoBookResult } from "./explicit-content";

/** Fork: the books Romance.io was asked about. `review` holds those it had no match for that nobody has set aside. */
export const ROMANCE_IO_LINK_VIEWS = ["review", "linked", "ignored"] as const;
export type RomanceIoLinkView = (typeof ROMANCE_IO_LINK_VIEWS)[number];

export const ROMANCE_IO_LINKS_PAGE_SIZE = 25;
export const ROMANCE_IO_LINKS_MAX_SELECTION = 1000;

export interface RomanceIoLinkedBook {
  bookId: number;
  title: string | null;
  authorName: string | null;
  ageGroupId: number | null;
  /** The book's page on Romance.io, or null when it has none. */
  url: string | null;
  result: RomanceIoBookResult;
}

export interface RomanceIoLinksPage {
  items: RomanceIoLinkedBook[];
  /** The page given back, which is the last one when the page asked for is past the end. */
  page: number;
  pageSize: number;
  /** Books in each view that fit the search and the age group. */
  counts: Record<RomanceIoLinkView, number>;
  /** Romance.io is switched on, so it can be searched and linked to. */
  active: boolean;
}

/** A book Romance.io's search came up with. */
export interface RomanceIoCandidate {
  id: string;
  title: string;
  authors: string[];
  /** From 0 to 5, or null when nobody has rated it. */
  level: number | null;
  url: string | null;
}

export interface LinkRomanceIoBookRequest {
  /** The id, or the address of the book's page on Romance.io. */
  romanceIo: string;
}

export interface RomanceIoLinksFilter {
  q?: string;
  ageGroupId?: number;
}

/** Either the books themselves, or everything in the list that fits a filter. */
export interface IgnoreRomanceIoBooksRequest {
  ignored: boolean;
  bookIds?: number[];
  filter?: RomanceIoLinksFilter;
}

export interface IgnoreRomanceIoBooksResult {
  changed: number;
}
