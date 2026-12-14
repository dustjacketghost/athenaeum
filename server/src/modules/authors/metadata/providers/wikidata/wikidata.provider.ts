import { Injectable, Logger } from '@nestjs/common';
import { AUTHOR_PROVIDER_SUPPORTED_FIELDS, AuthorMetadataCandidate, AuthorMetadataField, AuthorMetadataProviderKey } from '@bookorbit/types';

import { canonicalId, canonicalText } from '../../../../../common/provider-cache/canonicalize';
import { markProviderDegraded, markProviderFailed, markProviderTruncated } from '../../../../../common/provider-cache/provider-call-context';
import type { ProviderCacheSpec } from '../../../../../common/provider-cache/provider-cache-spec';
import { sanitizeLogValue } from '../../../../../common/utils/log-sanitize.utils';
import { authorProviderFetch, authorRequestSignal, describeProviderFetchError, describeProviderHttpError, fetchErrorCode } from '../author-fetch';
import { AuthorMetadataProviderError, AuthorMetadataSearchParams, IdentifiableAuthorMetadataProvider } from '../author-metadata-provider';
import { authorProviderCacheContext } from '../author-provider-cache';
import {
  WikidataApiError,
  WikidataEntitiesResponse,
  WikidataEntity,
  WikidataSearchResponse,
  WikidataStatement,
  WikidataTimeValue,
  WikipediaExtractResponse,
} from './wikidata.types';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const COMMONS_FILE_PATH = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
const ENTITY_PAGE = 'https://www.wikidata.org/wiki/';
// Wikimedia asks automated clients for a User-Agent that names the tool and how to reach it.
const HEADERS: HeadersInit = {
  'user-agent': 'BookOrbit/1.0 (https://bookorbit.app) author-metadata',
  accept: 'application/json',
};
const REQUEST_TIMEOUT_MS = 12_000;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const PHOTO_WIDTH = 500;
const MAX_LINKED_LABELS = 20;
const QID = /^Q[1-9]\d*$/;
const MAX_LIFE_YEAR = 9999;

const PROP = {
  instanceOf: 'P31',
  occupation: 'P106',
  image: 'P18',
  birth: 'P569',
  death: 'P570',
  website: 'P856',
  genre: 'P136',
  influencedBy: 'P737',
  pseudonym: 'P742',
} as const;

const HUMAN = 'Q5';
const GREGORIAN = 'http://www.wikidata.org/entity/Q1985727';

// A name search finds everyone who shares the name, so a person only counts as an author when
// Wikidata calls them one or links them to a book site. That keeps a same-named athlete's photo
// off an author no other provider knew.
const WRITER_OCCUPATIONS = new Set([
  'Q36180', // writer
  'Q482980', // author
  'Q6625963', // novelist
  'Q49757', // poet
  'Q28389', // screenwriter
  'Q214917', // playwright
  'Q11774202', // essayist
  'Q1930187', // journalist
  'Q4853732', // children's writer
  'Q18844224', // science fiction writer
  'Q15949613', // short story writer
  'Q4263842', // literary critic
  'Q333634', // translator
]);
const BOOK_SITE_IDS = [
  'P2963', // Goodreads author
  'P648', // Open Library
  'P1233', // ISFDB author
  'P7400', // LibraryThing author
  'P1938', // Project Gutenberg author
];

type FetchOp = 'search' | 'entities' | 'labels' | 'wikipedia';

@Injectable()
export class WikidataAuthorMetadataProvider implements IdentifiableAuthorMetadataProvider {
  readonly key = AuthorMetadataProviderKey.WIKIDATA;
  readonly label = 'Wikidata';
  readonly identifiable = true as const;
  readonly supportedFields: readonly AuthorMetadataField[] = AUTHOR_PROVIDER_SUPPORTED_FIELDS[AuthorMetadataProviderKey.WIKIDATA];
  // Wikidata fills in for authors the other providers do not know, often less famous ones who share a
  // name with another writer, so an automatic match needs the name to point at one person.
  readonly autoMatchNeedsUniqueName = true;

  private readonly logger = new Logger(WikidataAuthorMetadataProvider.name);

  // Every failure throws or marks the call failed, so an empty answer is a real "no author by that name".
  readonly cache: ProviderCacheSpec<AuthorMetadataSearchParams> = {
    version: 1,
    trustEmpty: true,
    context: () => Promise.resolve(authorProviderCacheContext(true)),
    describeSearch: (params) => {
      const name = canonicalText(params.name);
      if (!name) return null;
      return { inputs: { name }, maxCandidates: this.normalizeLimit(params.limit) };
    },
    describeLookup: (providerId) => {
      const id = canonicalId(providerId);
      return id ? { inputs: { id: id.toUpperCase() } } : null;
    },
  };

  async search(params: AuthorMetadataSearchParams): Promise<AuthorMetadataCandidate[]> {
    const name = params.name?.trim();
    if (!name) return [];
    const limit = this.normalizeLimit(params.limit);

    const found = await this.fetchJson<WikidataSearchResponse>(
      'search',
      wikidataUrl({ action: 'wbsearchentities', search: name, language: 'en', uselang: 'en', type: 'item', limit: String(Math.min(50, limit * 2)) }),
      params.signal,
    );
    if (!Array.isArray(found.search)) {
      markProviderFailed('wikidata_unexpected_search_body');
      return [];
    }
    const ids = [...new Set(found.search.map((row) => row.id).filter((id): id is string => typeof id === 'string' && QID.test(id)))];
    if (ids.length === 0) return [];

    const entities = await this.fetchEntities(ids, params.signal);
    const candidates: AuthorMetadataCandidate[] = [];
    for (const id of ids) {
      const entity = entities.get(id);
      if (!entity || !isAuthor(entity)) continue;
      const candidate = this.toCandidate(entity, { description: englishText(entity.descriptions) });
      if (!candidate) {
        markProviderDegraded('wikidata_unmapped_entity');
        continue;
      }
      candidates.push(candidate);
      if (candidates.length >= limit) break;
    }
    // Only this page was checked, so "nobody here" is not proof that no author has the name.
    if (candidates.length === 0 && found['search-continue'] !== undefined) markProviderTruncated();
    return candidates;
  }

  async lookupById(providerId: string, _region?: string, signal?: AbortSignal): Promise<AuthorMetadataCandidate | null> {
    const id = providerId.trim().toUpperCase();
    if (!QID.test(id)) return null;

    const entities = await this.fetchEntities([id], signal);
    // A merged item answers under the id it was merged into.
    const entity = entities.get(id) ?? [...entities.values()][0];
    if (!entity) return null;

    const genreIds = itemIds(entity, PROP.genre).slice(0, MAX_LINKED_LABELS);
    const influenceIds = itemIds(entity, PROP.influencedBy).slice(0, MAX_LINKED_LABELS);
    const article = entity.sitelinks?.enwiki?.title?.trim();

    const [labels, biography] = await Promise.all([
      this.fetchLabels([...new Set([...genreIds, ...influenceIds])], signal),
      article ? this.fetchWikipediaIntro(article, signal) : Promise.resolve(undefined),
    ]);

    const genres = uniqueText(genreIds.map((genreId) => labels.get(genreId)).map((label) => (label ? titleCase(label) : undefined)));
    const influences = uniqueText(influenceIds.map((influenceId) => labels.get(influenceId)));
    const candidate = this.toCandidate(entity, {
      description: biography,
      genres: genres.length > 0 ? genres : undefined,
      influences: influences.length > 0 ? influences : undefined,
    });
    if (!candidate) markProviderFailed('wikidata_unexpected_lookup_body');
    return candidate;
  }

  private async fetchEntities(ids: string[], signal?: AbortSignal): Promise<Map<string, WikidataEntity>> {
    const body = await this.fetchJson<WikidataEntitiesResponse>(
      'entities',
      wikidataUrl({
        action: 'wbgetentities',
        ids: ids.join('|'),
        props: 'labels|descriptions|claims|sitelinks',
        languages: 'en|mul',
        sitefilter: 'enwiki',
      }),
      signal,
    );
    if (body.error?.code === 'no-such-entity') return new Map();
    if (!body.entities || typeof body.entities !== 'object') {
      markProviderFailed('wikidata_unexpected_entities_body');
      return new Map();
    }
    const entities = new Map<string, WikidataEntity>();
    for (const entity of Object.values(body.entities)) {
      if (entity?.id && entity.missing === undefined) entities.set(entity.id, entity);
    }
    return entities;
  }

  private async fetchLabels(ids: string[], signal?: AbortSignal): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const body = await this.fetchJson<WikidataEntitiesResponse>(
      'labels',
      wikidataUrl({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: 'en|mul' }),
      signal,
    );
    if (!body.entities || typeof body.entities !== 'object') {
      markProviderFailed('wikidata_unexpected_labels_body');
      this.logger.warn(
        '[author.wikidata] [fail] op=labels errorClass=WikidataApiError error="no entities" - wikidata labels response had no entities',
      );
      throw new AuthorMetadataProviderError('Wikidata sent back an answer that could not be read', { transient: true });
    }
    const labels = new Map<string, string>();
    for (const entity of Object.values(body.entities)) {
      const label = englishText(entity?.labels);
      if (entity?.id && label) labels.set(entity.id, label);
    }
    return labels;
  }

  private async fetchWikipediaIntro(title: string, signal?: AbortSignal): Promise<string | undefined> {
    const url = `${WIKIPEDIA_API}?${new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      titles: title,
      format: 'json',
      formatversion: '2',
    }).toString()}`;
    const body = await this.fetchJson<WikipediaExtractResponse>('wikipedia', url, signal);
    const page = body.query?.pages?.[0];
    if (!page || page.missing) return undefined;
    const intro = cleanWikipediaExtract(page.extract);
    return intro ? `${intro}\n\n(From Wikipedia)` : undefined;
  }

  private toCandidate(
    entity: WikidataEntity,
    extra: { description?: string; genres?: string[]; influences?: string[] },
  ): AuthorMetadataCandidate | null {
    const providerId = entity.id?.trim() ?? '';
    const name = englishText(entity.labels) ?? '';
    if (!QID.test(providerId) || !name) return null;

    const birth = lifeDate(bestStatements(entity, PROP.birth));
    const death = lifeDate(bestStatements(entity, PROP.death));
    const imageFile = stringValues(entity, PROP.image)[0];
    const website = stringValues(entity, PROP.website).find(isHttpUrl);
    const ownName = name.toLowerCase();
    const penNames = uniqueText(stringValues(entity, PROP.pseudonym)).filter((penName) => penName.toLowerCase() !== ownName);

    return {
      provider: this.key,
      providerId,
      name,
      description: extra.description || undefined,
      imageUrl: imageFile ? commonsImageUrl(imageFile) : undefined,
      sourceUrl: `${ENTITY_PAGE}${providerId}`,
      birthDate: birth.date,
      birthYear: birth.year,
      deathDate: death.date,
      deathYear: death.year,
      website,
      genres: extra.genres,
      influences: extra.influences,
      penNames: penNames.length > 0 ? penNames : undefined,
    };
  }

  private normalizeLimit(limit?: number): number {
    if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
    return Math.max(1, Math.min(MAX_LIMIT, Math.floor(Number(limit))));
  }

  private async fetchJson<T extends object>(op: FetchOp, url: string, signal?: AbortSignal): Promise<T> {
    const startedAt = Date.now();
    this.logger.debug(`[author.wikidata] [start] op=${op} - wikidata request started`);
    let res: Response;
    try {
      res = await authorProviderFetch(url, { headers: HEADERS, signal: authorRequestSignal(REQUEST_TIMEOUT_MS, signal) });
    } catch (error) {
      const errorClass = error instanceof Error ? error.name : 'UnknownError';
      const message = sanitizeLogValue(error instanceof Error ? error.message : 'unknown error');
      this.logger.warn(
        `[author.wikidata] [fail] op=${op} durationMs=${Date.now() - startedAt} errorClass=${errorClass} code=${fetchErrorCode(error) ?? 'none'} error="${message}" - wikidata request failed`,
      );
      throw new AuthorMetadataProviderError(describeProviderFetchError(this.label, error), { transient: true });
    }

    if (!res.ok) {
      this.logger.warn(`[author.wikidata] [fail] op=${op} status=${res.status} durationMs=${Date.now() - startedAt} - wikidata request failed`);
      throw new AuthorMetadataProviderError(describeProviderHttpError(this.label, res.status), {
        httpStatus: res.status,
        retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
        transient: res.status === 429 || res.status >= 500,
      });
    }

    let body: T;
    try {
      body = (await res.json()) as T;
    } catch (error) {
      markProviderFailed('wikidata_malformed_json');
      throw error;
    }

    // The API answers an overload ("maxlag") or a bad request with a 200 and an error body.
    const apiError = (body as WikidataApiError).error;
    if (apiError?.code && apiError.code !== 'no-such-entity') {
      markProviderFailed(`wikidata_api_${apiError.code}`);
      this.logger.warn(
        `[author.wikidata] [fail] op=${op} durationMs=${Date.now() - startedAt} errorClass=WikidataApiError error="${sanitizeLogValue(apiError.code)}" - wikidata request failed`,
      );
      throw new AuthorMetadataProviderError(describeApiError(apiError.code), {
        retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
        transient: apiError.code === 'maxlag' || apiError.code === 'ratelimited',
      });
    }

    this.logger.debug(`[author.wikidata] [end] op=${op} status=${res.status} durationMs=${Date.now() - startedAt} - wikidata request completed`);
    return body;
  }
}

function wikidataUrl(params: Record<string, string>): string {
  // No maxlag: Wikidata counts its query service backlog in it, which often sits far above 5 seconds and
  // would turn away every read. maxlag is meant to slow bots that edit; these requests only read.
  return `${WIKIDATA_API}?${new URLSearchParams({ ...params, format: 'json' }).toString()}`;
}

function describeApiError(code: string): string {
  if (code === 'maxlag') return 'Wikidata is busy right now and asked us to try again later';
  if (code === 'ratelimited') return 'Wikidata asked us to slow down (too many requests)';
  return `Wikidata turned the request down (${code})`;
}

function isAuthor(entity: WikidataEntity): boolean {
  if (!itemIds(entity, PROP.instanceOf).includes(HUMAN)) return false;
  if (itemIds(entity, PROP.occupation).some((occupation) => WRITER_OCCUPATIONS.has(occupation))) return true;
  return BOOK_SITE_IDS.some((property) => stringValues(entity, property).length > 0);
}

/** Preferred statements when there are any, otherwise the normal ones; deprecated ones never count. */
function bestStatements(entity: WikidataEntity, property: string): WikidataStatement[] {
  const live = (entity.claims?.[property] ?? []).filter((statement) => statement.rank !== 'deprecated' && statement.mainsnak?.snaktype === 'value');
  const preferred = live.filter((statement) => statement.rank === 'preferred');
  return preferred.length > 0 ? preferred : live;
}

function itemIds(entity: WikidataEntity, property: string): string[] {
  const ids: string[] = [];
  for (const statement of bestStatements(entity, property)) {
    const value = statement.mainsnak?.datavalue?.value as { id?: unknown } | undefined;
    if (typeof value?.id === 'string' && QID.test(value.id) && !ids.includes(value.id)) ids.push(value.id);
  }
  return ids;
}

function stringValues(entity: WikidataEntity, property: string): string[] {
  const values: string[] = [];
  for (const statement of bestStatements(entity, property)) {
    const value = statement.mainsnak?.datavalue?.value;
    const text = typeof value === 'string' ? value : (value as { text?: unknown } | undefined)?.text;
    if (typeof text === 'string' && text.trim()) values.push(text.trim());
  }
  return values;
}

/**
 * A full date only when Wikidata knows the day in the Gregorian calendar; a year alone otherwise,
 * so a Julian-calendar or month-precision date never turns into a wrong day.
 */
export function lifeDate(statements: WikidataStatement[]): { date?: string; year?: number } {
  const value = statements[0]?.mainsnak?.datavalue?.value as WikidataTimeValue | undefined;
  const match = value?.time?.match(/^([+-])(\d{1,16})-(\d{2})-(\d{2})T/);
  if (!match || typeof value?.precision !== 'number' || value.precision < 9) return {};

  const [, sign, rawYear, month, day] = match;
  const year = Number(rawYear) * (sign === '-' ? -1 : 1);
  // Life years outside this range are not authors' and would not fit the integer year columns.
  if (!Number.isSafeInteger(year) || year === 0 || Math.abs(year) > MAX_LIFE_YEAR) return {};

  const fullDate = value.precision >= 11 && year >= 1 && value.calendarmodel === GREGORIAN && isRealDate(year, Number(month), Number(day));
  return fullDate ? { date: `${String(year).padStart(4, '0')}-${month}-${day}`, year } : { year };
}

// Wikibase accepts any day from 1 to 31 in any month, so 2020-02-31 has to be caught here.
function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function commonsImageUrl(file: string): string {
  return `${COMMONS_FILE_PATH}${encodeURIComponent(file.replace(/ /g, '_'))}?width=${PHOTO_WIDTH}`;
}

/** Plain-text intros keep the brackets of the pronunciation guides they drop, as in "Name ( ; born 1975)". */
export function cleanWikipediaExtract(extract: string | undefined): string {
  return (extract ?? '')
    .split(/\n+/)
    .map((paragraph) =>
      paragraph
        .replace(/\(\s*[;,]\s*/g, '(')
        .replace(/\s*\(\s*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
}

function englishText(values: Record<string, { value?: string }> | undefined): string | undefined {
  const text = values?.en?.value ?? values?.mul?.value;
  return text?.trim() || undefined;
}

function uniqueText(values: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    const text = value?.trim();
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    unique.push(text);
  }
  return unique;
}

// Wikidata labels genres in lower case ("science fiction"); Goodreads, the other genre source, capitalizes them.
function titleCase(value: string): string {
  return value.replace(/(^|[\s-])(\p{Ll})/gu, (_match, lead: string, letter: string) => `${lead}${letter.toUpperCase()}`);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number.parseInt(value, 10);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const dateMs = new Date(value).getTime();
  if (!Number.isFinite(dateMs)) return null;
  const delta = dateMs - Date.now();
  return delta > 0 ? delta : null;
}
