import { setTimeout as delay } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';
import { AUTHOR_PROVIDER_SUPPORTED_FIELDS, AuthorMetadataCandidate, AuthorMetadataField, AuthorMetadataProviderKey } from '@bookorbit/types';

import { canonicalId, canonicalText } from '../../../../../common/provider-cache/canonicalize';
import { markProviderDegraded, markProviderFailed } from '../../../../../common/provider-cache/provider-call-context';
import type { ProviderCacheSpec } from '../../../../../common/provider-cache/provider-cache-spec';
import { toBearerAuthorization } from '../../../../../common/utils/bearer-token.utils';
import { parsePublishedDateKey } from '../../../../../common/utils/published-date.utils';
import { sanitizeLogValue } from '../../../../../common/utils/log-sanitize.utils';
import { ProviderConfigService } from '../../../../metadata-preferences/provider-config.service';
import { authorProviderFetch, authorRequestSignal, describeProviderFetchError, describeProviderHttpError, fetchErrorCode } from '../author-fetch';
import { AuthorMetadataProviderError, AuthorMetadataSearchParams, IdentifiableAuthorMetadataProvider } from '../author-metadata-provider';
import { authorProviderCacheContext } from '../author-provider-cache';
import { HardcoverAuthorLookupResponse, HardcoverAuthorRow, HardcoverAuthorSearchDocument, HardcoverAuthorSearchResponse } from './hardcover.types';

const GRAPHQL_ENDPOINT = 'https://api.hardcover.app/v1/graphql';
const AUTHOR_PAGE = 'https://hardcover.app/authors/';
const REQUEST_TIMEOUT_MS = 12_000;
// Hardcover allows 60 requests a minute per key, shared with book metadata fetches.
const REQUEST_GAP_MS = 1_500;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

// The default author search also matches series names and book titles, which ranks the author of
// a same-named series above the person searched for, so only the name fields are searched.
const SEARCH_QUERY = `
  query AuthorSearch($q: String!, $limit: Int!) {
    search(query: $q, query_type: "Author", per_page: $limit, page: 1, fields: "name,name_personal,alternate_names", weights: "3,3,2", typos: "1") {
      results
    }
  }
`;

const LOOKUP_QUERY = `
  query AuthorBySlug($slug: String!) {
    authors(where: { slug: { _eq: $slug } }, limit: 1) {
      id
      name
      slug
      bio
      born_date
      born_year
      death_date
      death_year
      image { url }
    }
  }
`;

type Op = 'search' | 'lookup';

@Injectable()
export class HardcoverAuthorMetadataProvider implements IdentifiableAuthorMetadataProvider {
  readonly key = AuthorMetadataProviderKey.HARDCOVER;
  readonly label = 'Hardcover';
  readonly identifiable = true as const;
  readonly supportedFields: readonly AuthorMetadataField[] = AUTHOR_PROVIDER_SUPPORTED_FIELDS[AuthorMetadataProviderKey.HARDCOVER];
  // Hardcover holds many small-press authors who share a name, so an automatic match needs one clear person.
  readonly autoMatchNeedsUniqueName = true;

  private readonly logger = new Logger(HardcoverAuthorMetadataProvider.name);
  private nextRequestAt = 0;

  readonly cache: ProviderCacheSpec<AuthorMetadataSearchParams> = {
    version: 1,
    trustEmpty: true,
    context: async () => authorProviderCacheContext((await this.apiKey()) !== null),
    describeSearch: (params) => {
      const name = canonicalText(params.name);
      if (!name) return null;
      return { inputs: { name }, maxCandidates: this.normalizeLimit(params.limit) };
    },
    describeLookup: (providerId) => {
      const id = canonicalId(providerId);
      return id ? { inputs: { id } } : null;
    },
  };

  constructor(private readonly providerConfig: ProviderConfigService) {}

  async search(params: AuthorMetadataSearchParams): Promise<AuthorMetadataCandidate[]> {
    const apiKey = await this.apiKey();
    if (!apiKey) return [];

    const name = params.name?.trim();
    if (!name) return [];

    const limit = this.normalizeLimit(params.limit);
    const body = await this.post<HardcoverAuthorSearchResponse>('search', SEARCH_QUERY, { q: name, limit }, apiKey, params.signal);
    const hits = body.data?.search?.results?.hits;
    if (!Array.isArray(hits)) {
      markProviderFailed('hardcover_author_search_without_hits');
      return [];
    }

    const seen = new Set<string>();
    const candidates: AuthorMetadataCandidate[] = [];
    for (const hit of hits) {
      const candidate = this.fromSearchDocument(hit?.document);
      if (!candidate) {
        markProviderDegraded('hardcover_author_unmapped_hit');
        continue;
      }
      if (seen.has(candidate.providerId)) continue;
      seen.add(candidate.providerId);
      candidates.push(candidate);
      if (candidates.length >= limit) break;
    }
    return candidates;
  }

  async lookupById(providerId: string, _region?: string, signal?: AbortSignal): Promise<AuthorMetadataCandidate | null> {
    const apiKey = await this.apiKey();
    if (!apiKey) return null;

    const slug = providerId.trim().toLowerCase();
    if (!SLUG.test(slug)) return null;

    const body = await this.post<HardcoverAuthorLookupResponse>('lookup', LOOKUP_QUERY, { slug }, apiKey, signal);
    const rows = body.data?.authors;
    if (!Array.isArray(rows)) {
      markProviderFailed('hardcover_author_lookup_without_rows');
      return null;
    }
    return this.fromRow(rows[0]);
  }

  private async apiKey(): Promise<string | null> {
    const config = (await this.providerConfig.getConfig()).hardcover;
    const key = config.apiKey.trim();
    return config.enabled && key ? key : null;
  }

  private fromSearchDocument(doc: HardcoverAuthorSearchDocument | null | undefined): AuthorMetadataCandidate | null {
    const slug = doc?.slug?.trim().toLowerCase() ?? '';
    const name = squash(doc?.name);
    if (!SLUG.test(slug) || !name) return null;
    return {
      provider: this.key,
      providerId: slug,
      name,
      imageUrl: httpsUrl(doc?.image?.url),
      sourceUrl: `${AUTHOR_PAGE}${slug}`,
    };
  }

  private fromRow(row: HardcoverAuthorRow | undefined): AuthorMetadataCandidate | null {
    const slug = row?.slug?.trim().toLowerCase() ?? '';
    const name = squash(row?.name);
    if (!row || !SLUG.test(slug) || !name) return null;

    const birthDate = parsePublishedDateKey(row.born_date);
    const deathDate = parsePublishedDateKey(row.death_date);
    return {
      provider: this.key,
      providerId: slug,
      name,
      description: biography(row.bio),
      imageUrl: httpsUrl(row.image?.url),
      sourceUrl: `${AUTHOR_PAGE}${slug}`,
      birthDate,
      birthYear: lifeYear(row.born_year) ?? yearOf(birthDate),
      deathDate,
      deathYear: lifeYear(row.death_year) ?? yearOf(deathDate),
    };
  }

  private async post<T extends { errors?: unknown }>(
    op: Op,
    query: string,
    variables: Record<string, unknown>,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<T> {
    const startedAt = Date.now();
    this.logger.log(`[hardcover_author] [start] op=${op} method=POST`);
    try {
      await this.waitForSlot(signal);
      const res = await authorProviderFetch(GRAPHQL_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: toBearerAuthorization(apiKey) },
        body: JSON.stringify({ query, variables }),
        signal: authorRequestSignal(REQUEST_TIMEOUT_MS, signal),
      });
      if (!res.ok) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
        this.logger.warn(
          `[hardcover_author] [fail] op=${op} method=POST status=${res.status} durationMs=${Date.now() - startedAt} message="non-ok response"`,
        );
        throw new AuthorMetadataProviderError(describeProviderHttpError(this.label, res.status), {
          httpStatus: res.status,
          retryAfterMs,
          transient: res.status === 429 || res.status >= 500,
        });
      }
      let body: T;
      try {
        body = (await res.json()) as T;
      } catch (error) {
        markProviderFailed('hardcover_author_malformed_json');
        throw error;
      }
      // GraphQL reports query and permission faults inside a 200 answer.
      if (typeof body !== 'object' || body === null || body.errors !== undefined) {
        markProviderFailed('hardcover_author_graphql_error');
        this.logger.warn(
          `[hardcover_author] [fail] op=${op} method=POST status=${res.status} durationMs=${Date.now() - startedAt} message="graphql error body"`,
        );
        throw new AuthorMetadataProviderError('Hardcover could not answer the author request', { transient: true });
      }
      this.logger.log(`[hardcover_author] [end] op=${op} method=POST status=${res.status} durationMs=${Date.now() - startedAt}`);
      return body;
    } catch (error) {
      if (error instanceof AuthorMetadataProviderError) throw error;
      const message = sanitizeLogValue(error instanceof Error ? error.message : 'unknown error');
      this.logger.warn(
        `[hardcover_author] [fail] op=${op} method=POST durationMs=${Date.now() - startedAt} code=${fetchErrorCode(error) ?? 'none'} error="${message}"`,
      );
      throw new AuthorMetadataProviderError(describeProviderFetchError(this.label, error), { transient: true });
    }
  }

  /** Reserves the next request slot before waiting, so concurrent callers queue instead of bunching up. */
  private async waitForSlot(signal?: AbortSignal): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextRequestAt);
    this.nextRequestAt = slot + REQUEST_GAP_MS;
    if (slot > now) await this.sleep(slot - now, signal);
  }

  private async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    await delay(ms, undefined, { signal });
  }

  private normalizeLimit(limit?: number): number {
    if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
    return Math.max(1, Math.min(MAX_LIMIT, Math.floor(Number(limit))));
  }
}

function squash(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** Keeps the paragraph breaks Hardcover stores, and drops runs of blank lines and stray spaces. */
function biography(value: string | null | undefined): string | undefined {
  const text = (value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || undefined;
}

function httpsUrl(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') ? trimmed : undefined;
}

function lifeYear(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 9999 ? value : undefined;
}

function yearOf(date: string | undefined): number | undefined {
  return date ? lifeYear(Number(date.slice(0, 4))) : undefined;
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
