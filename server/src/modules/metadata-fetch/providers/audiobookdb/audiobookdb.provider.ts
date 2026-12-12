import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import { AUDIOBOOKDB_PROVIDER_KEY, type AudiobookDbProviderConfig, type MetadataCandidate, type MetadataProviderKey } from '@bookorbit/types';

import { markProviderDegraded } from '../../../../common/provider-cache/provider-call-context';
import type { ProviderCacheSpec } from '../../../../common/provider-cache/provider-cache-spec';
import { ProviderConfigService } from '../../../metadata-preferences/provider-config.service';
import type { IdentifiableProvider } from '../metadata-provider';
import type { MetadataSearchParams } from '../metadata-search-params';
import { audiobookGate, pickSearchInputs, providerCacheContext, requestedMax } from '../provider-cache';
import { allowsAudiobookProviders, normalizeMaxCandidates, rethrowWithPartialCandidates } from '../provider-utils';
import { AudiobookDbClient } from './audiobookdb.client';
import { audiobookDbReleaseUrl, mapAudiobookDbRelease, releasesOf } from './audiobookdb.mapper';

const MAX_RESULTS = 10;
/** Each book costs one more AudiobookDB call, so only the best few are opened. */
const MAX_BOOKS_OPENED = 5;
/** A book with many recordings would otherwise crowd out every other match. */
const MAX_RELEASES_PER_BOOK = 4;
const MIN_QUERY_LENGTH = 3;
const RELEASE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Fork: AudiobookDB, a community audiobook catalogue. Off until an admin turns it on; an API key is
 * optional. Its key has no id column, so `source` is external: stored ids, links and the editor's id
 * field all follow the external-provider path, while its settings sit with the built-ins.
 */
@Injectable()
export class AudiobookDbProvider implements IdentifiableProvider {
  readonly key = AUDIOBOOKDB_PROVIDER_KEY as MetadataProviderKey;
  readonly label = 'AudiobookDB';
  readonly identifiable = true as const;
  readonly source = 'external' as const;
  readonly color = '#c2410c';
  readonly coverShape = 'square' as const;
  readonly mediaKinds = ['audiobook'] as const;

  readonly cache: ProviderCacheSpec<MetadataSearchParams> = {
    version: 1,
    trustEmpty: false,
    authoritativeLookupStatuses: [404],
    context: async () => {
      const config = await this.config();
      // Keyed callers see more of each record, so a key change must not serve anonymous answers.
      return providerCacheContext(config.enabled, { keyed: config.apiKey ? createHash('sha256').update(config.apiKey).digest('hex') : null });
    },
    describeSearch: (params) => {
      const audiobook = audiobookGate(params);
      const directId = directLookupId(params);
      if (directId) return { inputs: { directId, audiobook } };
      return { inputs: { ...pickSearchInputs(params, ['title', 'author']), audiobook }, maxCandidates: requestedMax(params) };
    },
    describeLookup: (providerId) => ({ inputs: { id: providerId } }),
  };

  constructor(
    private readonly client: AudiobookDbClient,
    private readonly providerConfig: ProviderConfigService,
  ) {}

  bookUrl(id: string): string | undefined {
    return RELEASE_ID.test(id) ? audiobookDbReleaseUrl(id) : undefined;
  }

  async search(params: MetadataSearchParams): Promise<MetadataCandidate[]> {
    const { enabled, apiKey } = await this.config();
    if (!enabled || !allowsAudiobookProviders(params)) return [];

    const directId = directLookupId(params);
    if (directId) {
      const candidate = await this.lookupRelease(directId, apiKey, params.signal);
      return candidate ? [candidate] : [];
    }

    const query = params.title?.trim() ?? '';
    if (query.length < MIN_QUERY_LENGTH) return [];
    const limit = normalizeMaxCandidates(params.maxCandidatesPerProvider, MAX_RESULTS);
    const author = primaryAuthor(params.author);

    let hits = await this.client.searchBooks(query, author, apiKey, params.signal);
    // The author filter wants AudiobookDB's spelling of the name, so a miss is retried on the title alone.
    if (hits.length === 0 && author) hits = await this.client.searchBooks(query, null, apiKey, params.signal);

    const bookIds = [...new Set(hits.map((hit) => (typeof hit?.id === 'string' ? hit.id.trim() : '')).filter(Boolean))].slice(
      0,
      Math.min(limit, MAX_BOOKS_OPENED),
    );

    const candidates: MetadataCandidate[] = [];
    try {
      for (const bookId of bookIds) {
        const book = await this.client.book(bookId, apiKey, params.signal);
        if (!book) {
          markProviderDegraded('audiobookdb.search: book skipped');
          continue;
        }
        for (const release of releasesOf(book).slice(0, MAX_RELEASES_PER_BOOK)) {
          const candidate = mapAudiobookDbRelease(book, release);
          if (candidate) candidates.push(candidate);
        }
        if (candidates.length >= limit) break;
      }
    } catch (error) {
      rethrowWithPartialCandidates(error, candidates);
    }
    return candidates.slice(0, limit);
  }

  async lookupById(providerId: string, signal?: AbortSignal): Promise<MetadataCandidate | null> {
    const { enabled, apiKey } = await this.config();
    if (!enabled) return null;
    return this.lookupRelease(providerId, apiKey, signal);
  }

  private async lookupRelease(releaseId: string, apiKey: string, signal?: AbortSignal): Promise<MetadataCandidate | null> {
    if (!RELEASE_ID.test(releaseId)) return null;
    const release = await this.client.release(releaseId, apiKey, signal);
    const bookId = typeof release?.book?.id === 'string' ? release.book.id.trim() : '';
    if (!release || !bookId) return null;
    const book = await this.client.book(bookId, apiKey, signal);
    if (!book) return null;
    // A merged book redirects to the surviving one, whose release list may hold a fuller record.
    const listed = releasesOf(book).find((candidate) => candidate.id === releaseId);
    return mapAudiobookDbRelease(book, { ...listed, ...definedFields(release), id: releaseId });
  }

  private async config(): Promise<AudiobookDbProviderConfig> {
    const config = (await this.providerConfig.getConfig()).audiobookdb;
    return { enabled: config?.enabled === true, apiKey: config?.apiKey.trim() ?? '' };
  }
}

function directLookupId(params: MetadataSearchParams): string | undefined {
  return params.existingProviderIds?.[AUDIOBOOKDB_PROVIDER_KEY]?.trim() || undefined;
}

/** BookOrbit may send several authors in one string; AudiobookDB's filter takes one name. */
export function primaryAuthor(author: string | undefined): string | null {
  const first = author?.split(/[,;&]| and /i)[0]?.trim();
  return first ? first : null;
}

function definedFields<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined && field !== null)) as Partial<T>;
}
