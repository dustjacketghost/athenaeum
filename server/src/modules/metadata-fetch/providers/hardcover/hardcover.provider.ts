import { Injectable, Logger } from '@nestjs/common';
import { MetadataCandidate, MetadataProviderKey, type CoverMedium, type MetadataProviderProblem } from '@bookorbit/types';

import { ProviderConfigService } from '../../../metadata-preferences/provider-config.service';
import { markProviderFailed, ProviderCallRecord, runWithProviderCallRecord } from '../../../../common/provider-cache/provider-call-context';
import type { ProviderCacheSpec } from '../../../../common/provider-cache/provider-cache-spec';
import { parseHardcoverEditionId } from '../../../../common/utils/hardcover-id.utils';
import { candidateHasNormalizedIsbn, normalizeMetadataIsbn } from '../../isbn-match';
import { IdentifiableProvider } from '../metadata-provider';
import { MetadataSearchParams } from '../metadata-search-params';
import { pickSearchInputs, providerCacheContext, widenedPageSize } from '../provider-cache';
import { PROVIDER_LIMITS } from '../provider-constants';
import { searchPageSize } from '../provider-utils';
import { HardcoverClient } from './hardcover.client';
import { mapBookWithEditions, mapSearchDocument } from './hardcover.mapper';
import { HardcoverBookWithEditions, HardcoverSearchDocument } from './hardcover.types';

function editionMedium(params: MetadataSearchParams | undefined): CoverMedium {
  return params?.isAudiobook ? 'audio' : 'ebook';
}

function mapBook(book: HardcoverBookWithEditions, medium: CoverMedium): MetadataCandidate[] {
  try {
    return mapBookWithEditions(book, medium);
  } catch (err) {
    markProviderFailed('hardcover: book did not map');
    throw err;
  }
}

function mapDocument(doc: HardcoverSearchDocument): MetadataCandidate {
  try {
    return mapSearchDocument(doc);
  } catch (err) {
    markProviderFailed('hardcover: search document did not map');
    throw err;
  }
}

const EBOOK_READING_FORMAT_ID = 4;

/** Fork: one ebook edition of a book, for telling when that format came out. */
export interface HardcoverEbookEdition {
  title: string;
  language?: string;
  releaseDate?: string;
}

@Injectable()
export class HardcoverProvider implements IdentifiableProvider {
  readonly key = MetadataProviderKey.HARDCOVER;
  readonly label = 'Hardcover';
  readonly identifiable = true as const;
  readonly editionFollowsMedium = true;

  private readonly logger = new Logger(HardcoverProvider.name);

  readonly cache: ProviderCacheSpec<MetadataSearchParams> = {
    // Fork: 5 is upstream's 4 (pinned editions) plus the fork's tags and moods, so answers cached without either are asked again.
    version: 5,
    trustEmpty: true,
    context: async () => {
      const { enabled, apiKey } = (await this.providerConfig.getConfig()).hardcover;
      return providerCacheContext(enabled && Boolean(apiKey));
    },
    // An ISBN search that finds nothing falls back to title and author, so every field is part of the key.
    describeSearch: (params) => ({
      inputs: {
        ...pickSearchInputs(params, ['title', 'author', 'isbn', 'hardcoverEditionId']),
        isAudiobook: editionMedium(params) === 'audio',
        pageSize: widenedPageSize(params, PROVIDER_LIMITS.DEFAULT_SEARCH_RESULTS),
      },
    }),
    describeLookup: (providerId, params) => ({
      inputs: {
        id: providerId,
        isAudiobook: editionMedium(params) === 'audio',
        hardcoverEditionId: params?.hardcoverEditionId,
        isbn: params?.isbn,
      },
    }),
  };

  constructor(
    private readonly client: HardcoverClient,
    private readonly providerConfig: ProviderConfigService,
  ) {}

  async search(params: MetadataSearchParams): Promise<MetadataCandidate[]> {
    const { enabled, apiKey } = await this.providerConfig.getConfig().then((c) => c.hardcover);
    if (!enabled || !apiKey) return [];
    const signal = params.signal;

    if (params.isbn) {
      const pinnedEditionId = parseHardcoverEditionId(params.hardcoverEditionId) ?? undefined;
      const books = await this.client.searchByIsbn(params.isbn, apiKey, signal, pinnedEditionId);
      if (books.length > 0) {
        const candidates = books.flatMap((book) => mapBook(book, editionMedium(params)));
        const pinned = pinnedEditionId ? candidates.find((candidate) => candidate.hardcoverEditionId === String(pinnedEditionId)) : undefined;
        return pinned ? [pinned] : candidates;
      }
    }

    const pageSize = searchPageSize(params, PROVIDER_LIMITS.DEFAULT_SEARCH_RESULTS);

    // An author alone is a browsing search for what they wrote. After a missed ISBN it is not: the
    // caller retries without the ISBN when it wants that.
    if (!params.title) {
      if (!params.author || params.isbn) return [];
      return (await this.client.searchBooksByAuthor(params.author, apiKey, signal, pageSize)).map(mapDocument);
    }

    const searchDocuments = async (query: string) => (await this.client.searchBooks(query, apiKey, signal, pageSize)).map(mapDocument);

    if (params.author) {
      const candidates = await searchDocuments(`${params.title} ${params.author}`);
      if (candidates.length > 0) return candidates;
      this.logger.debug(`Hardcover: no results for title+author, retrying with title only`);
    }

    return searchDocuments(params.title);
  }

  async lookupById(providerId: string, signal?: AbortSignal, params?: MetadataSearchParams): Promise<MetadataCandidate | null> {
    const { enabled, apiKey } = await this.providerConfig.getConfig().then((c) => c.hardcover);
    if (!enabled || !apiKey) return null;

    const pinnedEditionId = parseHardcoverEditionId(params?.hardcoverEditionId) ?? undefined;
    const book = await this.client.lookupBySlug(providerId, apiKey, signal, pinnedEditionId);
    if (!book) return null;

    const candidates = mapBook(book, editionMedium(params));

    if (pinnedEditionId) {
      const pinned = candidates.find((candidate) => candidate.hardcoverEditionId === String(pinnedEditionId));
      if (pinned) return pinned;
    }

    const requestedIsbn = normalizeMetadataIsbn(params?.isbn);
    if (requestedIsbn) {
      return candidates.find((candidate) => candidateHasNormalizedIsbn(candidate, requestedIsbn)) ?? null;
    }

    return candidates[0] ?? null;
  }

  /**
   * Fork: a book's ebook editions only. The search and lookup answers fall back to the book's own
   * date, which is usually the print one, so they cannot say whether an ebook exists.
   */
  async findEbookEditions(slug: string, signal?: AbortSignal): Promise<{ editions: HardcoverEbookEdition[]; trouble?: MetadataProviderProblem }> {
    const { enabled, apiKey } = await this.providerConfig.getConfig().then((c) => c.hardcover);
    if (!enabled || !apiKey) return { editions: [] };
    const record = new ProviderCallRecord();
    const book = await runWithProviderCallRecord(record, () => this.client.lookupBySlug(slug, apiKey, signal));
    const editions = (book?.editions ?? [])
      .filter((edition) => edition.reading_format_id === EBOOK_READING_FORMAT_ID)
      .map((edition) => ({ title: edition.title ?? book!.title, language: edition.language?.code2, releaseDate: edition.release_date }));
    return record.trouble ? { editions, trouble: record.trouble } : { editions };
  }
}
