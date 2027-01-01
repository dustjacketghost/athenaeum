import { Injectable, Logger } from '@nestjs/common';
import { coverShapeFromSize, MetadataCandidate, MetadataProviderKey, parseSeriesIndex } from '@bookorbit/types';

import { ProviderConfigService } from '../../../metadata-preferences/provider-config.service';
import { markProviderDegraded, markProviderFailed, reportProviderProblem } from '../../../../common/provider-cache/provider-call-context';
import type { ProviderCacheSpec } from '../../../../common/provider-cache/provider-cache-spec';
import { amazonRequestHeaders, describeAmazonPage, isAmazonBotChallenge, isSearchResultsPage } from '../../../../common/utils/amazon-http.utils';
import { sanitizeLogValue } from '../../../../common/utils/log-sanitize.utils';
import { amazonOrigin } from '../../../../common/utils/metadata-provider-hosts.utils';
import { publishedYearFromDateKey } from '../../../../common/utils/published-date.utils';
import { fetchWithThrottle } from '../../fetch-with-throttle';
import { ProviderThrottleError } from '../../provider-throttle.error';
import { IdentifiableProvider } from '../metadata-provider';
import { PROVIDER_DELAYS_MS, PROVIDER_LIMITS, PROVIDER_TIMEOUT_MS } from '../provider-constants';
import { MetadataSearchParams } from '../metadata-search-params';
import { pickSearchInputs, providerCacheContext, requestedMax } from '../provider-cache';
import { buildRequestSignal, normalizeMaxCandidates, rethrowWithPartialCandidates, sleep } from '../provider-utils';
import { amazonLocaleCookies } from './amazon-locale-cookies';
import { isListingOf, readListings, type AmazonListing } from './amazon-listings';
import { extractAsins, parseBookPage } from './amazon.scraper';

/** Book pages that may come back empty before a search stops asking for more: a block covers them all. */
const MAX_MISSED_PAGES = 2;

@Injectable()
export class AmazonProvider implements IdentifiableProvider {
  readonly key = MetadataProviderKey.AMAZON;
  readonly label = 'Amazon';
  readonly identifiable = true as const;
  readonly isbnLastForAudiobooks = true;

  private readonly logger = new Logger(AmazonProvider.name);

  readonly cache: ProviderCacheSpec<MetadataSearchParams> = {
    version: 1,
    trustEmpty: false,
    context: async () => {
      const { enabled, domain, cookie } = (await this.providerConfig.getConfig()).amazon;
      return providerCacheContext(enabled, { domain, hasCookie: Boolean(cookie), localeCookies: amazonLocaleCookies(cookie) });
    },
    // The ISBN alone forms the query whenever one is given; title and author only matter without it.
    describeSearch: (params) => ({
      inputs: {
        ...(params.isbn ? { isbn: params.isbn } : pickSearchInputs(params, ['title', 'author'])),
        ...(params.releaseDateOnly ? { releaseDateOnly: true } : {}),
      },
      maxCandidates: requestedMax(params),
    }),
    describeLookup: (providerId) => ({ inputs: { id: providerId } }),
  };

  constructor(private readonly providerConfig: ProviderConfigService) {}

  async search(params: MetadataSearchParams): Promise<MetadataCandidate[]> {
    const { enabled, domain, cookie } = await this.providerConfig.getConfig().then((c) => c.amazon);
    if (!enabled) return [];

    const maxCandidates = normalizeMaxCandidates(params.maxCandidatesPerProvider, PROVIDER_LIMITS.AMAZON_MAX_RESULTS);
    const html = await this.fetchResults(params, domain, cookie, params.signal);
    if (html === null) return [];
    if (params.releaseDateOnly && params.title) return this.findListing(html, params, domain, cookie);
    const asins = extractAsins(html, maxCandidates);

    const results: MetadataCandidate[] = [];
    let listings: AmazonListing[] | undefined;
    let pagesRead = 0;
    let pagesMissed = 0;
    try {
      for (const asin of asins) {
        let candidate: MetadataCandidate | null = null;
        if (pagesMissed < MAX_MISSED_PAGES) {
          if (results.length > 0) {
            await sleep(PROVIDER_DELAYS_MS.AMAZON_BETWEEN_REQUESTS, params.signal);
          }
          candidate = await this.fetchByAsin(asin, domain, cookie, params.signal);
          if (candidate) pagesRead++;
          else pagesMissed++;
        }
        if (!candidate) {
          markProviderDegraded('amazon.search: listing in place of product page');
          listings ??= readListings(html);
          const listing = listings.find((entry) => entry.linkedAsins.includes(asin) && !results.some((shown) => shown.providerId === entry.asin));
          if (listing) candidate = summaryCandidate(listing, domain);
        }
        if (candidate) results.push(candidate);
      }
    } catch (err) {
      rethrowWithPartialCandidates(err, results);
    }
    // Counted as a failure so that a complete answer saved earlier is shown instead of summaries.
    if (results.length > 0 && pagesRead === 0) markProviderFailed('amazon.search: no product page could be read');
    return results;
  }

  async lookupById(providerId: string, signal?: AbortSignal): Promise<MetadataCandidate | null> {
    const { enabled, domain, cookie } = await this.providerConfig.getConfig().then((c) => c.amazon);
    if (!enabled) return null;
    return this.fetchByAsin(providerId, domain, cookie, signal, true);
  }

  /**
   * Fork: Amazon stops sending book pages to a server that opens many of them, while its results
   * page keeps working. That page already dates the edition on show, so the book page is opened only
   * when the Kindle edition is not the one on show or has no date. With no Kindle edition the book is
   * still listed, for its cover, but undated: a print date says nothing about the ebook.
   */
  private async findListing(html: string, params: MetadataSearchParams, domain: string, cookie: string): Promise<MetadataCandidate[]> {
    const matching = readListings(html).filter((listing) => isListingOf(listing, params.title!, params.author));
    const kindle = matching.find((listing) => listing.kindleAsin);
    if (!kindle) return matching.slice(0, 1).map((listing) => listingCandidate(listing, domain));
    const listed = listingCandidate(kindle, domain);
    if (listed.publishedDate) return [listed];
    const opened = await this.fetchByAsin(listed.providerId, domain, cookie, params.signal);
    return [opened ? { ...opened, displayTitle: kindle.fullTitle } : listed];
  }

  private async fetchResults(params: MetadataSearchParams, domain: string, cookie: string, signal?: AbortSignal): Promise<string | null> {
    const query = params.isbn?.trim() || [params.title, params.author].filter(Boolean).join(' ');
    if (!query) return null;
    const url = `${amazonOrigin(domain)}/gp/aw/s?k=${encodeURIComponent(query)}&i=stripbooks`;
    const html = await this.fetchHtml(url, cookie, 'search', query, undefined, signal);
    if (html !== null && !isSearchResultsPage(html)) {
      markProviderDegraded('amazon.search: not a results page');
      this.reportUnreadablePage('search', html);
    }
    return html;
  }

  private async fetchByAsin(
    asin: string,
    domain: string,
    cookie: string,
    signal?: AbortSignal,
    isStoredId = false,
  ): Promise<MetadataCandidate | null> {
    const url = new URL(`/dp/${encodeURIComponent(asin)}`, amazonOrigin(domain));
    const html = await this.fetchHtml(url.toString(), cookie, 'lookup', undefined, asin, signal, isStoredId);
    if (html === null) return null;
    const data = parseBookPage(html);
    if (!data.title) {
      markProviderDegraded('amazon.lookup: product page did not parse');
      this.reportUnreadablePage('lookup', html, asin);
      return null;
    }
    return {
      provider: MetadataProviderKey.AMAZON,
      providerId: asin,
      title: data.title,
      subtitle: data.subtitle,
      authors: data.authors?.length ? data.authors : undefined,
      description: data.description,
      isbn13: data.isbn13,
      isbn10: data.isbn10,
      publisher: data.publisher,
      publishedDate: data.publishedDate,
      publishedYear: data.publishedYear,
      language: data.language,
      pageCount: data.pageCount,
      seriesName: data.seriesName,
      seriesIndex: parseSeriesIndex(data.seriesIndex) ?? undefined,
      seriesTotalBooks: data.seriesTotalBooks,
      coverUrl: data.coverUrl,
      ...(data.coverUrl
        ? {
            coverShape: coverShapeFromSize(data.coverWidth, data.coverHeight),
            ...(data.coverWidth && data.coverHeight ? { coverWidth: data.coverWidth, coverHeight: data.coverHeight } : {}),
          }
        : {}),
      genres: data.tags?.length ? data.tags : undefined,
      sourceUrl: url.toString(),
      ...(data.communityRating !== undefined ? { communityRating: data.communityRating } : {}),
      ...(data.communityRatingCount !== undefined ? { communityRatingCount: data.communityRatingCount } : {}),
    };
  }

  private reportUnreadablePage(op: 'search' | 'lookup', html: string, providerId?: string): void {
    const page = describeAmazonPage(html);
    reportProviderProblem({ reason: 'unreadable', ...(page ? { page } : {}) });
    this.logger.warn(
      `[amazon] [fail] op=${op}${providerId ? ` providerId="${sanitizeLogValue(providerId)}"` : ''} htmlLength=${html.length} page="${sanitizeLogValue(page ?? '')}" message="unrecognised page"`,
    );
  }

  private async fetchHtml(
    url: string,
    cookie = '',
    op: 'search' | 'lookup' = 'search',
    query?: string,
    providerId?: string,
    signal?: AbortSignal,
    isStoredId = false,
  ): Promise<string | null> {
    const headers = amazonRequestHeaders(cookie);
    const startedAt = Date.now();
    const safeQuery = query ? sanitizeLogValue(query) : undefined;
    const safeProviderId = providerId ? sanitizeLogValue(providerId) : undefined;
    this.logger.log(`[amazon] [start] op=${op}${safeQuery ? ` query="${safeQuery}"` : ''}${safeProviderId ? ` providerId="${safeProviderId}"` : ''}`);
    try {
      const res = await fetchWithThrottle(url, { headers, signal: buildRequestSignal(PROVIDER_TIMEOUT_MS.SCRAPE, signal) });
      if (!res.ok) {
        const unknownId = isStoredId && res.status === 404;
        reportProviderProblem({ reason: unknownId ? 'unknown_id' : 'refused', httpStatus: res.status });
        this.logger.warn(
          `[amazon] [fail] op=${op}${safeQuery ? ` query="${safeQuery}"` : ''}${safeProviderId ? ` providerId="${safeProviderId}"` : ''} status=${res.status} durationMs=${Date.now() - startedAt} message="non-ok response"`,
        );
        return null;
      }
      const html = await res.text();
      if (isAmazonBotChallenge(html)) {
        markProviderDegraded('amazon: bot challenge');
        reportProviderProblem({ reason: 'bot_check' });
        throw new ProviderThrottleError(undefined, 'bot challenge');
      }
      this.logger.log(
        `[amazon] [end] op=${op}${safeQuery ? ` query="${safeQuery}"` : ''}${safeProviderId ? ` providerId="${safeProviderId}"` : ''} status=${res.status} durationMs=${Date.now() - startedAt}`,
      );
      return html;
    } catch (err) {
      if (err instanceof ProviderThrottleError) {
        this.logger.warn(
          `[amazon] [fail] op=${op}${safeQuery ? ` query="${safeQuery}"` : ''}${safeProviderId ? ` providerId="${safeProviderId}"` : ''} durationMs=${Date.now() - startedAt} message="throttled"`,
        );
        throw err;
      }
      markProviderFailed(`amazon.${op}: unusable response`);
      reportProviderProblem({ reason: 'unreachable' });
      this.logger.warn(
        `[amazon] [fail] op=${op}${safeQuery ? ` query="${safeQuery}"` : ''}${safeProviderId ? ` providerId="${safeProviderId}"` : ''} durationMs=${Date.now() - startedAt} message="${err instanceof Error ? err.message : String(err)}"`,
      );
      return null;
    }
  }
}

/** For a release date check: the Kindle edition, dated only when it is the edition on show. */
function listingCandidate(listing: AmazonListing, domain: string): MetadataCandidate {
  const summary = summaryCandidate(listing, domain, listing.kindleAsin);
  return { ...summary, displayTitle: listing.fullTitle, ...(listing.kindleAsin ? {} : { publishedDate: undefined, publishedYear: undefined }) };
}

/** What the results page says, as the edition on show unless another is named, which then goes undated. */
function summaryCandidate(listing: AmazonListing, domain: string, asin = listing.asin): MetadataCandidate {
  const [title, ...subtitle] = listing.fullTitle.split(':');
  const publishedDate = listing.asin === asin ? listing.publishedDate : undefined;
  return {
    provider: MetadataProviderKey.AMAZON,
    providerId: asin,
    title: title!.trim(),
    subtitle: subtitle.join(':').trim() || undefined,
    authors: listing.authors.length > 0 ? listing.authors : undefined,
    publishedDate,
    publishedYear: publishedDate ? publishedYearFromDateKey(publishedDate) : undefined,
    seriesName: listing.seriesName,
    seriesIndex: parseSeriesIndex(listing.seriesIndex) ?? undefined,
    seriesTotalBooks: listing.seriesTotalBooks,
    coverUrl: listing.coverUrl,
    sourceUrl: new URL(`/dp/${encodeURIComponent(asin)}`, amazonOrigin(domain)).toString(),
    ...(listing.rating !== undefined ? { communityRating: listing.rating } : {}),
    ...(listing.ratingCount !== undefined ? { communityRatingCount: listing.ratingCount } : {}),
  };
}
