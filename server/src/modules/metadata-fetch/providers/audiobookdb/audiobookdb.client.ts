import { Injectable, Logger } from '@nestjs/common';

import { markProviderFailed } from '../../../../common/provider-cache/provider-call-context';
import { sanitizeLogValue } from '../../../../common/utils/log-sanitize.utils';
import { fetchWithThrottle } from '../../fetch-with-throttle';
import { ProviderThrottleError } from '../../provider-throttle.error';
import { PROVIDER_TIMEOUT_MS } from '../provider-constants';
import { buildRequestSignal, sleep } from '../provider-utils';
import type { AbdbBook, AbdbRelease, AbdbSearchHit } from './audiobookdb.types';

export const AUDIOBOOKDB_API_URL = 'https://api.audiobookdb.org/api';
// AudiobookDB refuses keyed calls without a real User-Agent.
export const AUDIOBOOKDB_USER_AGENT = 'Athenaeum/1.0 (+https://github.com/dustjacketghost/athenaeum)';
// Anonymous callers may make 5 requests a second; staying under 4 leaves room for other callers.
const MIN_REQUEST_INTERVAL_MS = 260;

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
}

@Injectable()
export class AudiobookDbClient {
  private readonly logger = new Logger(AudiobookDbClient.name);
  private nextRequestAt = 0;
  private csrfToken: string | null = null;

  /** Books whose title (or, with `author`, whose author credit) matches, best first. At most 10. */
  async searchBooks(query: string, author: string | null, apiKey: string, signal?: AbortSignal): Promise<AbdbSearchHit[]> {
    const body: Record<string, unknown> = { q: query, type: 'books' };
    if (author) body.filters = { person: author, role: 'Author' };
    const hits = apiKey
      ? await this.request('search', '/search', { method: 'POST', body, headers: keyHeaders(apiKey) }, signal)
      : await this.anonymousSearch(body, signal);
    if (hits === null) return [];
    if (!Array.isArray(hits)) {
      markProviderFailed('audiobookdb.search: answer was not a list');
      return [];
    }
    return hits as AbdbSearchHit[];
  }

  /** A book with its releases, or null when AudiobookDB has no such book or the call failed. */
  async book(id: string, apiKey: string, signal?: AbortSignal): Promise<AbdbBook | null> {
    const path = `/books/${encodeURIComponent(id)}?include=releases`;
    return record<AbdbBook>('book', await this.request('book', path, { headers: keyHeaders(apiKey) }, signal));
  }

  /** One release, or null when AudiobookDB has no such release or the call failed. */
  async release(id: string, apiKey: string, signal?: AbortSignal): Promise<AbdbRelease | null> {
    const path = `/releases/${encodeURIComponent(id)}`;
    return record<AbdbRelease>('release', await this.request('release', path, { headers: keyHeaders(apiKey) }, signal));
  }

  /**
   * Anonymous searches must carry AudiobookDB's double-submit CSRF token. A rejected token is
   * replaced once; any other failure stops.
   */
  private async anonymousSearch(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = this.csrfToken ?? (await this.primeCsrf(signal));
      if (!token) return null;
      const headers = { 'X-CSRF-Token': token, Cookie: `csrf_token=${token}` };
      const result = await this.request('search', '/search', { method: 'POST', body, headers }, signal, { csrfRetry: attempt === 0 });
      if (result !== CSRF_REJECTED) return result;
      this.csrfToken = null;
    }
    return null;
  }

  private async primeCsrf(signal?: AbortSignal): Promise<string | null> {
    await this.pace(signal);
    const startedAt = Date.now();
    try {
      const res = await fetchWithThrottle(`${AUDIOBOOKDB_API_URL}/stats?csrf=1`, {
        headers: { 'User-Agent': AUDIOBOOKDB_USER_AGENT, Accept: 'application/json' },
        signal: buildRequestSignal(PROVIDER_TIMEOUT_MS.DEFAULT, signal),
      });
      await res.arrayBuffer().catch(() => undefined);
      const token = res.ok ? csrfCookie(res.headers.getSetCookie()) : null;
      if (!token) {
        markProviderFailed('audiobookdb.csrf: no search token');
        this.logger.warn(
          `[audiobookdb.csrf] [fail] status=${res.status} durationMs=${Date.now() - startedAt} errorClass=HttpError error="no search token" - AudiobookDB search token missing`,
        );
        return null;
      }
      this.csrfToken = token;
      return token;
    } catch (error) {
      if (error instanceof ProviderThrottleError) throw error;
      markProviderFailed('audiobookdb.csrf: unreachable');
      this.logFailure('csrf', startedAt, error);
      return null;
    }
  }

  private async request(
    operation: string,
    path: string,
    options: RequestOptions,
    signal?: AbortSignal,
    flags: { csrfRetry?: boolean } = {},
  ): Promise<unknown> {
    await this.pace(signal);
    const headers: Record<string, string> = { 'User-Agent': AUDIOBOOKDB_USER_AGENT, Accept: 'application/json', ...options.headers };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const keyed = 'X-API-Key' in headers;
    const startedAt = Date.now();
    try {
      const res = await fetchWithThrottle(
        `${AUDIOBOOKDB_API_URL}${path}`,
        {
          method: options.method ?? 'GET',
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          // A redirect could carry the key or the search to another host.
          redirect: 'error',
          signal: buildRequestSignal(PROVIDER_TIMEOUT_MS.DEFAULT, signal),
        },
        { acceptedStatuses: [404] },
      );
      if (res.status === 404) {
        await res.arrayBuffer().catch(() => undefined);
        return null;
      }
      if (!res.ok) {
        await res.arrayBuffer().catch(() => undefined);
        if (res.status === 403 && flags.csrfRetry) return CSRF_REJECTED;
        markProviderFailed(`audiobookdb.${operation}: status ${res.status}`);
        this.logger.warn(
          `[audiobookdb.${operation}] [fail] status=${res.status} keyed=${keyed} durationMs=${Date.now() - startedAt} errorClass=HttpError error="non-ok response" - AudiobookDB request failed`,
        );
        return null;
      }
      return await res.json();
    } catch (error) {
      if (error instanceof ProviderThrottleError) throw error;
      markProviderFailed(`audiobookdb.${operation}: unusable response`);
      this.logFailure(operation, startedAt, error);
      return null;
    }
  }

  private async pace(signal?: AbortSignal): Promise<void> {
    const now = Date.now();
    const scheduled = Math.max(now, this.nextRequestAt);
    this.nextRequestAt = scheduled + MIN_REQUEST_INTERVAL_MS;
    if (scheduled > now) await sleep(scheduled - now, signal);
  }

  private logFailure(operation: string, startedAt: number, error: unknown): void {
    const errorClass = error instanceof Error ? error.name : 'UnknownError';
    const message = sanitizeLogValue(error instanceof Error ? error.message : String(error));
    this.logger.warn(
      `[audiobookdb.${operation}] [fail] durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${message}" - AudiobookDB request failed`,
    );
  }
}

const CSRF_REJECTED = Symbol('csrf-rejected');

function keyHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { 'X-API-Key': apiKey } : {};
}

/** A detail answer must be one JSON object; anything else is a broken answer, not a missing record. */
function record<T>(operation: string, body: unknown): T | null {
  if (body === null) return null;
  if (typeof body !== 'object' || Array.isArray(body)) {
    markProviderFailed(`audiobookdb.${operation}: answer was not a record`);
    return null;
  }
  return body as T;
}

function csrfCookie(setCookies: string[]): string | null {
  for (const header of setCookies) {
    const first = header.split(';', 1)[0]?.trim() ?? '';
    if (first.startsWith('csrf_token=')) {
      const value = first.slice('csrf_token='.length);
      if (value) return value;
    }
  }
  return null;
}
