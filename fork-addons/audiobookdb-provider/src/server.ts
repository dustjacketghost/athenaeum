import type { IncomingMessage, ServerResponse } from 'node:http';

import { UpstreamError } from './audiobookdb-client.ts';
import { PROVIDER_INFO } from './info.ts';
import { DEFAULT_LIMIT, MAX_LIMIT, type AudiobookDbProvider } from './provider.ts';

export type Log = (line: string) => void;

/**
 * Serves BookOrbit's external metadata provider contract. Logs carry the path and status only:
 * the titles people look up are their reading, and the Authorization header is their key.
 */
export function createHandler(provider: AudiobookDbProvider, log: Log) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const startedAt = Date.now();
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://provider.local');
    } catch {
      send(res, 400, { error: 'bad request' });
      return;
    }
    const route = routeName(url.pathname);
    let status = 500;
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        status = send(res, 405, { error: 'method not allowed' });
        return;
      }
      const authorization = headerValue(req.headers.authorization);
      if (url.pathname === '/provider/info') {
        status = send(res, 200, PROVIDER_INFO);
      } else if (url.pathname === '/health') {
        status = send(res, 200, { ok: true });
      } else if (url.pathname === '/search') {
        const result = await provider.search(
          {
            query: url.searchParams.get('query') ?? '',
            author: url.searchParams.get('author'),
            limit: limitParam(url.searchParams.get('limit')),
          },
          authorization,
        );
        status = send(res, 200, result.partial ? { matches: result.matches, partial: true } : { matches: result.matches });
      } else if (url.pathname.startsWith('/book/')) {
        const id = decodeId(url.pathname.slice('/book/'.length));
        const book = id ? await provider.lookup(id, authorization) : null;
        status = book ? send(res, 200, book) : send(res, 404, { error: 'not found' });
      } else {
        status = send(res, 404, { error: 'not found' });
      }
    } catch (error) {
      if (error instanceof UpstreamError) {
        if (error.status === 429 && error.retryAfterSeconds !== undefined) res.setHeader('Retry-After', String(error.retryAfterSeconds));
        status = send(res, error.status, { error: error.message });
        log(
          `[audiobookdb.${route}] [fail] status=${status} upstreamStatus=${error.upstreamStatus ?? 'none'} durationMs=${Date.now() - startedAt} error="${error.message}"`,
        );
        return;
      }
      status = send(res, 500, { error: 'internal error' });
      log(
        `[audiobookdb.${route}] [fail] status=500 durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Unknown'}`,
      );
      return;
    }
    if (route !== 'health') log(`[audiobookdb.${route}] [end] status=${status} durationMs=${Date.now() - startedAt}`);
  };
}

function send(res: ServerResponse, status: number, body: unknown): number {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
  return status;
}

function routeName(pathname: string): string {
  if (pathname === '/provider/info') return 'info';
  if (pathname === '/search') return 'search';
  if (pathname.startsWith('/book/')) return 'lookup';
  if (pathname === '/health') return 'health';
  return 'unknown';
}

function headerValue(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : null;
}

function limitParam(raw: string | null): number {
  const value = Number.parseInt(raw ?? '', 10);
  if (!Number.isInteger(value) || value < 1) return DEFAULT_LIMIT;
  return Math.min(value, MAX_LIMIT);
}

function decodeId(raw: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}
