import { Injectable, Logger } from '@nestjs/common';
import { lastValueFrom, timeout, toArray } from 'rxjs';
import { languageSubtagOf, MetadataProviderKey } from '@bookorbit/types';
import type { BookRequestReleaseCheckSite, MetadataCandidate, MetadataProviderProblem, MetadataProviderSearchOutcome } from '@bookorbit/types';

import type { CacheDirective } from '../../../common/provider-cache/provider-cache-spec';
import { foldTextForComparison, mainTitlePart, symmetricTitleSimilarity } from '../../../common/text-match/title-match';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import { parsePublishedDateKey } from '../../../common/utils/published-date.utils';
import { MetadataFetchService } from '../../metadata-fetch/metadata-fetch.service';
import { HardcoverProvider } from '../../metadata-fetch/providers/hardcover/hardcover.provider';
import { ProviderThrottleError } from '../../metadata-fetch/provider-throttle.error';
import { ProviderThrottleTracker } from '../../metadata-fetch/provider-throttle.tracker';
import { ProviderConfigService } from '../../metadata-preferences/provider-config.service';

export type DatedKind = 'ebook' | 'audiobook';

export interface RequestForDate {
  id: number;
  title: string;
  authors: string[];
  mediaKind: string;
  language?: string | null;
  publishedDate: string | null;
  coverUrl: string | null;
  releaseCheckFailed?: boolean;
}

export interface ReleaseDateSite {
  provider: MetadataProviderKey;
  label: string;
}

export interface SiteAnswer {
  site: BookRequestReleaseCheckSite;
  cover: string | null;
}

/** Audible first: it lists the release date for audiobooks most reliably, then Libro.fm. */
const AUDIO_DATE_PROVIDERS: MetadataProviderKey[] = [MetadataProviderKey.AUDIBLE, MetadataProviderKey.LIBROFM];
/** Amazon and Apple Books list the ebook edition's own date; the rest cover what they miss. */
const EBOOK_DATE_PROVIDERS: MetadataProviderKey[] = [
  MetadataProviderKey.AMAZON,
  MetadataProviderKey.ITUNES,
  MetadataProviderKey.KOBO,
  MetadataProviderKey.GOOGLE,
  MetadataProviderKey.HARDCOVER,
];
/** The settings page calls it iTunes; what is asked here is its ebook shop. */
const SITE_LABELS: Partial<Record<MetadataProviderKey, string>> = { [MetadataProviderKey.ITUNES]: 'Apple Books' };
/** Above the slowest site's own deadline (Kobo, 30 s), so a slow site ends by its own rules first. */
const SITE_TIMEOUT_MS = 35_000;
const HARDCOVER_EDITIONS_TIMEOUT_MS = 15_000;
/** Below this the result is likely another book with a similar name. */
const MIN_TITLE_SIMILARITY = 0.85;
/** The point of a re-check is a newer answer, so go live, but fall back to a stored answer if the site fails. */
const LIVE_DIRECTIVE: CacheDirective = { policy: 'refresh', allowFallback: true };

/**
 * Asks one site for a request's release date and says plainly how that went. A site that refuses,
 * stalls or is on a cooldown is reported as failed rather than as having nothing, because "no ebook
 * exists" may only be said when the sites actually answered. Never rejects for a site's own failure.
 */
@Injectable()
export class ReleaseDateSiteLookup {
  private readonly logger = new Logger(ReleaseDateSiteLookup.name);

  constructor(
    private readonly metadata: MetadataFetchService,
    private readonly throttle: ProviderThrottleTracker,
    private readonly providerConfig: ProviderConfigService,
    private readonly hardcover: HardcoverProvider,
  ) {}

  /** The sites to ask for a format, best first, leaving out any that are off or not set up. */
  async sitesFor(kind: DatedKind): Promise<ReleaseDateSite[]> {
    const statuses = new Map((await this.providerConfig.getProviderStatuses()).map((status) => [status.key, status]));
    return (kind === 'audiobook' ? AUDIO_DATE_PROVIDERS : EBOOK_DATE_PROVIDERS).flatMap((provider) => {
      const status = statuses.get(provider);
      return status?.enabled && status.configured ? [{ provider, label: SITE_LABELS[provider] ?? status.label }] : [];
    });
  }

  async ask(site: ReleaseDateSite, kind: DatedKind, request: RequestForDate, live: boolean): Promise<SiteAnswer> {
    if (this.throttle.isThrottled(site.provider)) return { site: { ...site, result: 'failed', outcome: 'throttled' }, cover: null };
    try {
      return await this.search(site, kind, request, live);
    } catch (error: unknown) {
      this.logger.warn(
        `[book_request.release_date_site] [fail] requestId=${request.id} provider=${site.provider} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - site could not be asked`,
      );
      return { site: { ...site, result: 'failed', outcome: outcomeOf(error) }, cover: null };
    }
  }

  private async search(site: ReleaseDateSite, kind: DatedKind, request: RequestForDate, live: boolean): Promise<SiteAnswer> {
    const audio = kind === 'audiobook';
    const events = await lastValueFrom(
      this.metadata
        .search(
          {
            title: request.title,
            author: request.authors[0],
            isAudiobook: audio,
            mediaKind: kind,
            ...(audio ? { includeAudiobookProviders: true } : {}),
            maxCandidatesPerProvider: 5,
          },
          [site.provider],
          ...(live ? [{ directive: LIVE_DIRECTIVE }] : []),
        )
        .pipe(toArray(), timeout(SITE_TIMEOUT_MS)),
      { defaultValue: [] },
    );

    const matched: MetadataCandidate[] = [];
    let outcome: MetadataProviderSearchOutcome | undefined;
    let problem: MetadataProviderProblem | undefined;
    for (const event of events) {
      if (event.kind === 'candidate' && matches(request, event.candidate, live && request.publishedDate !== null)) matched.push(event.candidate);
      if (event.kind === 'status') {
        outcome = event.status.outcome;
        problem = event.status.problem;
      }
      if (event.kind === 'run') problem ??= event.run.trouble;
    }

    const cover = matched.map((candidate) => candidate.coverUrl).find(isWebAddress) ?? null;
    let date = matched.map((candidate) => parsePublishedDateKey(candidate.publishedDate)).find((value) => value !== undefined);
    let listed = matched.length > 0;
    if (site.provider === MetadataProviderKey.HARDCOVER && matched.length > 0) {
      const ebooks = await this.hardcoverEbookDate(matched[0]!, request);
      date = ebooks.date;
      listed = ebooks.listed;
      problem ??= ebooks.trouble;
    }

    if (date) return { site: { ...site, result: 'found', date }, cover };
    if (outcome || problem) return { site: { ...site, result: 'failed', outcome: outcome ?? 'failed', ...(problem ? { problem } : {}) }, cover };
    return { site: { ...site, result: listed ? 'no_date' : 'not_found' }, cover };
  }

  /** Hardcover's search only knows the book's own date, usually print, so its ebook editions are asked for. */
  private async hardcoverEbookDate(
    candidate: MetadataCandidate,
    request: RequestForDate,
  ): Promise<{ date?: string; listed: boolean; trouble?: MetadataProviderProblem }> {
    if (!candidate.providerId) return { listed: false };
    const { editions, trouble } = await this.hardcover.findEbookEditions(candidate.providerId, AbortSignal.timeout(HARDCOVER_EDITIONS_TIMEOUT_MS));
    const wantedLanguage = languageSubtagOf(request.language);
    const own = editions.filter(
      (edition) => sameTitle(request.title, edition.title) && (!wantedLanguage || !edition.language || edition.language === wantedLanguage),
    );
    const [date] = own.flatMap((edition) => parsePublishedDateKey(edition.releaseDate) ?? []).sort();
    return { date, listed: own.length > 0, trouble };
  }
}

function outcomeOf(error: unknown): MetadataProviderSearchOutcome {
  if (error instanceof ProviderThrottleError) return 'throttled';
  return error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'failed';
}

/**
 * Same book: the main titles nearly agree and at least one author is shared. A request with no
 * author can match on the title alone, except when that would replace a date it already has.
 */
function matches(request: RequestForDate, candidate: MetadataCandidate, authorRequired: boolean): boolean {
  if (!candidate.title || !sameTitle(request.title, candidate.title)) return false;
  if (request.authors.length === 0) return !authorRequired;
  const wanted = new Set(request.authors.map(authorKey));
  return (candidate.authors ?? []).some((author) => wanted.has(authorKey(author)));
}

function sameTitle(left: string, right: string): boolean {
  return symmetricTitleSimilarity(mainTitlePart(left), mainTitlePart(right)) >= MIN_TITLE_SIMILARITY;
}

function authorKey(name: string): string {
  return foldTextForComparison(name).replace(/[^a-z0-9]/g, '');
}

function isWebAddress(value: string | undefined): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}
