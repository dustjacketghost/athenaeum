export interface ContentFilterRules {
  includeTagIds: number[];
  excludeTagIds: number[];
  includeGenreIds: number[];
  excludeGenreIds: number[];
  /**
   * When set, a book that fulfilled a request this user made or joined is exempt from every rule
   * above.
   * Carried on the rules rather than passed alongside them so the ~30 call sites that already
   * thread a `ContentFilterRules` through need no change; absent means today's behaviour.
   */
  exemptRequestsFromUserId?: number;
  /** Fork: hides books marked explicit. Not lifted by the request exemption above. */
  hideExplicit?: boolean;
  /** Fork: hides books in these age groups. Not lifted by the request exemption above. */
  hiddenAgeGroupIds?: number[];
  /** Fork: hides books with no age group. Not lifted by the request exemption above. */
  hideUnassignedAgeGroup?: boolean;
}

export interface ContentFilterNamedItem {
  id: number;
  name: string;
}

export interface ContentFilterRulesWithNames {
  includeTags: ContentFilterNamedItem[];
  excludeTags: ContentFilterNamedItem[];
  includeGenres: ContentFilterNamedItem[];
  excludeGenres: ContentFilterNamedItem[];
  seeOwnRequestedBooks: boolean;
}

export const EMPTY_CONTENT_FILTER_RULES: ContentFilterRules = {
  includeTagIds: [],
  excludeTagIds: [],
  includeGenreIds: [],
  excludeGenreIds: [],
};

export function isContentFilterEmpty(filters: ContentFilterRules): boolean {
  return (
    filters.includeTagIds.length === 0 &&
    filters.excludeTagIds.length === 0 &&
    filters.includeGenreIds.length === 0 &&
    filters.excludeGenreIds.length === 0 &&
    filters.hideExplicit !== true &&
    (filters.hiddenAgeGroupIds?.length ?? 0) === 0 &&
    filters.hideUnassignedAgeGroup !== true
  );
}
