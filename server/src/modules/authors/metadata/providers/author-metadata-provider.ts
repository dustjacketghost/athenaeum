import { AuthorMetadataCandidate, AuthorMetadataField, AuthorMetadataProviderKey } from '@bookorbit/types';

import type { ProviderCacheSpec } from '../../../../common/provider-cache/provider-cache-spec';

export type AuthorMetadataSearchParams = {
  name: string;
  region?: string;
  limit?: number;
  /** The caller's deadline; every request the provider makes is abandoned once it aborts. */
  signal?: AbortSignal;
};

export interface AuthorMetadataProvider {
  readonly key: AuthorMetadataProviderKey;
  readonly label: string;
  readonly identifiable: boolean;
  /** Fields this provider can actually return. Assigning it to any other field
   *  would be inert, so preferences and the settings UI both filter on this. */
  readonly supportedFields: readonly AuthorMetadataField[];
  /**
   * Fork: when true, an automatic match is skipped if two different people share the best-scoring
   * name, since picking the first would save the wrong person's details. The match picker still lists both.
   */
  readonly autoMatchNeedsUniqueName?: boolean;
  /** Absent for providers that have not opted into the metadata cache. */
  readonly cache?: ProviderCacheSpec<AuthorMetadataSearchParams>;
  search(params: AuthorMetadataSearchParams): Promise<AuthorMetadataCandidate[]>;
}

export interface IdentifiableAuthorMetadataProvider extends AuthorMetadataProvider {
  readonly identifiable: true;
  lookupById(providerId: string, region?: string, signal?: AbortSignal): Promise<AuthorMetadataCandidate | null>;
}

export function isIdentifiableAuthorProvider(p: AuthorMetadataProvider): p is IdentifiableAuthorMetadataProvider {
  return p.identifiable === true;
}

export class AuthorMetadataProviderError extends Error {
  readonly httpStatus: number | null;
  readonly retryAfterMs: number | null;
  readonly transient: boolean;
  /** Fork: the provider sent nothing because it is waiting out its own pause, so no attempt was spent. */
  readonly deferred: boolean;

  constructor(
    message: string,
    options?: {
      httpStatus?: number | null;
      retryAfterMs?: number | null;
      transient?: boolean;
      deferred?: boolean;
    },
  ) {
    super(message);
    this.name = 'AuthorMetadataProviderError';
    this.httpStatus = options?.httpStatus ?? null;
    this.retryAfterMs = options?.retryAfterMs ?? null;
    this.transient = options?.transient ?? false;
    this.deferred = options?.deferred ?? false;
  }
}
