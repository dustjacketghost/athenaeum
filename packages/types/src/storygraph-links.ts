import type { StorygraphLinkedBook } from "./storygraph";

/** Fork: the two halves of the StoryGraph links list. `review` holds the books nobody can vouch for yet. */
export const STORYGRAPH_LINK_VIEWS = ["review", "linked"] as const;
export type StorygraphLinkView = (typeof STORYGRAPH_LINK_VIEWS)[number];

export const STORYGRAPH_LINKS_PAGE_SIZE = 25;

/** The match method of a search by title and author: StoryGraph's top result, never compared with the book. */
export const STORYGRAPH_GUESS_METHOD = "title";

export interface StorygraphLinksPage {
  items: StorygraphLinkedBook[];
  /** The page given back, which is the last one when the page asked for is past the end. */
  page: number;
  pageSize: number;
  /** Books in each view that fit the search. */
  counts: Record<StorygraphLinkView, number>;
}

export interface ConfirmStorygraphLinkPayload {
  /** The guess the person looked at, so one replaced meanwhile is not confirmed unseen. */
  storygraphBookId: string;
}
