import type { AbdbBook, AbdbRelease, AbdbSearchHit } from './audiobookdb-types.ts';
import { Pacer } from './pacer.ts';

/** A failure to pass on to BookOrbit: `status` is what this add-on answers, not what AudiobookDB said. */
export class UpstreamError extends Error {
  readonly status: 401 | 429 | 502;
  readonly upstreamStatus: number | null;
  readonly retryAfterSeconds: number | undefined;

  constructor(status: 401 | 429 | 502, message: string, upstreamStatus: number | null = null, retryAfterSeconds?: number) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ClientOptions {
  apiUrl: string;
  userAgent: string;
  apiKey: string | null;
  fetch?: typeof fetch;
  pacer?: Pacer;
  timeoutMs?: number;
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
}

const MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60;

export class AudiobookDbClient {
  private readonly apiUrl: string;
  private readonly userAgent: string;
  private readonly apiKey: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly pacer: Pacer;
  private readonly timeoutMs: number;
  private csrfToken: string | null = null;

  constructor(options: ClientOptions) {
    this.apiUrl = options.apiUrl;
    this.userAgent = options.userAgent;
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetch ?? fetch;
    // Anonymous callers may make 5 requests a second; staying under 4 leaves room for retries.
    this.pacer = options.pacer ?? new Pacer(260);
    this.timeoutMs = options.timeoutMs ?? 8000;
  }

  /** Books whose title (or, with `author`, whose author credit) matches, best first. At most 10. */
  async searchBooks(query: string, author: string | null, authorization: string | null): Promise<AbdbSearchHit[]> {
    const body: Record<string, unknown> = { q: query, type: 'books' };
    if (author) body.filters = { person: author, role: 'Author' };
    const credentials = this.credentials(authorization);
    const hits = credentials ? await this.request('/search', { method: 'POST', body, headers: credentials }) : await this.anonymousSearch(body);
    if (!Array.isArray(hits)) throw new UpstreamError(502, 'AudiobookDB search answer was not a list');
    return hits as AbdbSearchHit[];
  }

  /** A book with its releases, or null when AudiobookDB has no such book. */
  async book(id: string, authorization: string | null): Promise<AbdbBook | null> {
    return record<AbdbBook>(
      await this.request(`/books/${encodeURIComponent(id)}?include=releases`, { headers: this.credentials(authorization) ?? {} }),
    );
  }

  /** One release, or null when AudiobookDB has no such release. */
  async release(id: string, authorization: string | null): Promise<AbdbRelease | null> {
    return record<AbdbRelease>(await this.request(`/releases/${encodeURIComponent(id)}`, { headers: this.credentials(authorization) ?? {} }));
  }

  /**
   * The header that identifies the caller: BookOrbit's saved Authorization header first, so the key
   * can live in BookOrbit's settings, then the add-on's own key. Null means an anonymous call.
   */
  private credentials(authorization: string | null): Record<string, string> | null {
    const incoming = authorization?.trim();
    if (incoming) return { Authorization: /\s/.test(incoming) ? incoming : `Bearer ${incoming}` };
    if (this.apiKey) return { 'X-API-Key': this.apiKey };
    return null;
  }

  /**
   * Anonymous searches must carry AudiobookDB's double-submit CSRF token. A rejected token is
   * replaced once; any other failure stops.
   */
  private async anonymousSearch(body: Record<string, unknown>): Promise<unknown> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = this.csrfToken ?? (await this.primeCsrf());
      try {
        return await this.request('/search', {
          method: 'POST',
          body,
          headers: { 'X-CSRF-Token': token, Cookie: `csrf_token=${token}` },
        });
      } catch (error) {
        if (!(error instanceof UpstreamError) || error.upstreamStatus !== 403 || attempt > 0) throw error;
        this.csrfToken = null;
      }
    }
    throw new UpstreamError(502, 'AudiobookDB refused the search');
  }

  private async primeCsrf(): Promise<string> {
    await this.pacer.wait();
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.apiUrl}/stats?csrf=1`, {
        headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new UpstreamError(502, 'AudiobookDB did not answer');
    }
    await res.arrayBuffer().catch(() => undefined);
    if (res.status === 429) throw new UpstreamError(429, 'AudiobookDB rate limit reached', 429, retryAfter(res));
    const token = csrfCookie(res.headers.getSetCookie());
    if (!token) throw new UpstreamError(502, 'AudiobookDB gave no search token');
    this.csrfToken = token;
    return token;
  }

  private async request(path: string, options: RequestOptions): Promise<unknown> {
    await this.pacer.wait();
    const headers: Record<string, string> = { 'User-Agent': this.userAgent, Accept: 'application/json', ...options.headers };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.apiUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new UpstreamError(502, 'AudiobookDB did not answer');
    }
    if (res.status === 404) {
      await res.arrayBuffer().catch(() => undefined);
      return null;
    }
    if (!res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      if (res.status === 429) throw new UpstreamError(429, 'AudiobookDB rate limit reached', 429, retryAfter(res));
      const keyed = 'Authorization' in headers || 'X-API-Key' in headers;
      if (keyed && (res.status === 401 || res.status === 403)) throw new UpstreamError(401, 'AudiobookDB refused the API key', res.status);
      throw new UpstreamError(502, `AudiobookDB answered ${res.status}`, res.status);
    }
    try {
      return await res.json();
    } catch {
      throw new UpstreamError(502, 'AudiobookDB answer was not JSON', res.status);
    }
  }
}

/** A detail answer must be one JSON object; anything else is a broken answer, not a missing record. */
function record<T>(body: unknown): T | null {
  if (body === null) return null;
  if (typeof body !== 'object' || Array.isArray(body)) throw new UpstreamError(502, 'AudiobookDB answer was not a record');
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

function retryAfter(res: Response): number | undefined {
  const raw = res.headers.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(Math.ceil(seconds), MAX_RETRY_AFTER_SECONDS);
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return undefined;
  return Math.min(Math.max(0, Math.ceil((date - Date.now()) / 1000)), MAX_RETRY_AFTER_SECONDS);
}
