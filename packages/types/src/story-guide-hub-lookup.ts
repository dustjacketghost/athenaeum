/** Fork: a book on BookOrbit Guides that looks like the one about to get a story guide. */
export interface StoryGuideHubMatch {
  /** The hub's id of the book, as in `/books/<id>`. */
  id: string;
  title: string;
  authors: string[];
  /** As the hub writes it, such as "The Mistborn Saga #1". */
  series: string | null;
  language: string;
  /** The best coverage among its guides, from 0 to 100. */
  coverage: number;
  guides: number;
  confirmations: number;
  /** The book's page on the hub, where its guides are downloaded. */
  url: string;
}

/**
 * Fork: what BookOrbit Guides has for a book, asked before a story guide is built.
 * - `found`: at least one match.
 * - `none`: the hub answered and has nothing that fits.
 * - `unavailable`: the hub could not be asked; building is not held up by it.
 */
export interface StoryGuideHubLookup {
  state: "found" | "none" | "unavailable";
  matches: StoryGuideHubMatch[];
  /** The hub's search for the book, for a person to look there themselves. */
  searchUrl: string;
}
