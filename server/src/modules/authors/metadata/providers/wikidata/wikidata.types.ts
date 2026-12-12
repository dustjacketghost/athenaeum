/** The parts of the Wikibase JSON the author provider reads. */

export type WikidataSnak = {
  snaktype?: string;
  datavalue?: { type?: string; value?: unknown };
};

export type WikidataStatement = {
  mainsnak?: WikidataSnak;
  rank?: 'preferred' | 'normal' | 'deprecated';
};

export type WikidataTimeValue = {
  time?: string;
  precision?: number;
  calendarmodel?: string;
};

export type WikidataEntity = {
  id?: string;
  missing?: string;
  labels?: Record<string, { value?: string }>;
  descriptions?: Record<string, { value?: string }>;
  claims?: Record<string, WikidataStatement[]>;
  sitelinks?: Record<string, { title?: string }>;
};

export type WikidataApiError = { error?: { code?: string; info?: string } };

export type WikidataSearchResponse = WikidataApiError & {
  search?: { id?: string; label?: string; description?: string }[];
  /** Present when the search has more results than this page. */
  'search-continue'?: number;
};

export type WikidataEntitiesResponse = WikidataApiError & {
  entities?: Record<string, WikidataEntity>;
};

export type WikipediaExtractResponse = {
  query?: { pages?: { title?: string; extract?: string; missing?: boolean }[] };
};
