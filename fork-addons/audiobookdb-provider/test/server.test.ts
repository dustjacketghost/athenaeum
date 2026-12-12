import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';

import { AudiobookDbClient } from '../src/audiobookdb-client.ts';
import { Pacer } from '../src/pacer.ts';
import { AudiobookDbProvider, primaryAuthor } from '../src/provider.ts';
import { createHandler } from '../src/server.ts';

const API = 'https://abdb.test/api';
const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./testdata/${name}`, import.meta.url), 'utf8'));

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
type Route = (call: Call) => Reply | undefined;

let calls: Call[] = [];
let routes: Route[] = [];
let logs: string[] = [];
let server: Server;
let base = '';
let apiKey: string | null = null;

const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, key) => {
    headers[key] = value;
  });
  const call: Call = {
    method: init?.method ?? 'GET',
    url: String(input),
    headers,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  for (const route of routes) {
    const reply = route(call);
    if (reply) {
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status ?? 200, headers: reply.headers });
    }
  }
  return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
}) as typeof fetch;

const csrfPrime: Route = (call) =>
  call.url.startsWith(`${API}/stats`) ? { body: {}, headers: { 'Set-Cookie': 'csrf_token=tok1; Path=/; HttpOnly' } } : undefined;
const books: Route = (call) => {
  if (call.url === `${API}/books/bk0000000001?include=releases`) return { body: fixture('book.json') };
  if (call.url === `${API}/books/bk0000000002?include=releases`) return { body: fixture('book2.json') };
  return undefined;
};
const searchFinds: Route = (call) => (call.url === `${API}/search` ? { body: fixture('search.json') } : undefined);

before(async () => {
  server = createServer((req, res) => {
    const client = new AudiobookDbClient({ apiUrl: API, userAgent: 'test-agent/1.0', apiKey, fetch: fakeFetch, pacer: new Pacer(0) });
    void createHandler(new AudiobookDbProvider(client), (line) => logs.push(line))(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

beforeEach(() => {
  calls = [];
  routes = [];
  logs = [];
  apiKey = null;
});

test('serves provider info with a fixed key', async () => {
  const res = await fetch(`${base}/provider/info`);
  const info = (await res.json()) as Record<string, unknown>;
  assert.equal(res.status, 200);
  assert.equal(info.key, 'audiobookdb');
  assert.equal(info.lookup, true);
  assert.deepEqual(info.mediaTypes, ['audiobook']);
  assert.equal(info.bookUrlTemplate, 'https://audiobookdb.org/releases/{id}');
});

test('anonymous search sends the CSRF token and returns one match per release', async () => {
  routes = [csrfPrime, searchFinds, books];
  const res = await fetch(`${base}/search?query=The%20Quiet%20Orchard&author=Mara%20Ellison&mediaType=audiobook&limit=10`);
  const body = (await res.json()) as { matches: { providerId: string; narrators?: string[] }[] };

  assert.equal(res.status, 200);
  assert.deepEqual(
    body.matches.map((match) => match.providerId),
    ['rl0000000001', 'rl0000000002', 'rl0000000003'],
  );
  const search = calls.find((call) => call.url === `${API}/search`);
  assert.deepEqual(search?.body, { q: 'The Quiet Orchard', type: 'books', filters: { person: 'Mara Ellison', role: 'Author' } });
  assert.equal(search?.headers['x-csrf-token'], 'tok1');
  assert.equal(search?.headers.cookie, 'csrf_token=tok1');
  assert.equal(search?.headers['user-agent'], 'test-agent/1.0');
  assert.equal(search?.headers.authorization, undefined);
});

test('a refused CSRF token is replaced once', async () => {
  let refusals = 0;
  routes = [
    csrfPrime,
    (call) => (call.url === `${API}/search` && refusals++ === 0 ? { status: 403, body: { error: 'csrf' } } : undefined),
    searchFinds,
    books,
  ];
  const res = await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=1`);
  const body = (await res.json()) as { matches: unknown[] };
  assert.equal(res.status, 200);
  assert.equal(body.matches.length, 1);
  assert.equal(calls.filter((call) => call.url.startsWith(`${API}/stats`)).length, 2);
});

test('forwards the key BookOrbit sends, as a bearer token', async () => {
  routes = [searchFinds, books];
  const res = await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=2`, { headers: { Authorization: 'abc123' } });
  assert.equal(res.status, 200);
  assert.ok(calls.every((call) => call.headers.authorization === 'Bearer abc123'));
  assert.equal(
    calls.some((call) => call.url.startsWith(`${API}/stats`)),
    false,
  );
});

test('uses the add-on key when BookOrbit sends none', async () => {
  apiKey = 'envkey';
  routes = [searchFinds, books];
  await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=1`);
  assert.ok(calls.every((call) => call.headers['x-api-key'] === 'envkey'));
});

test('retries without the author filter when it finds nothing', async () => {
  routes = [
    csrfPrime,
    (call) => (call.url === `${API}/search` && (call.body as { filters?: unknown }).filters ? { body: [] } : undefined),
    searchFinds,
    books,
  ];
  const res = await fetch(`${base}/search?query=The%20Quiet%20Orchard&author=M.%20Ellison`);
  const body = (await res.json()) as { matches: unknown[] };
  assert.equal(body.matches.length, 3);
  assert.equal(calls.filter((call) => call.url === `${API}/search`).length, 2);
});

test('honours the limit', async () => {
  routes = [csrfPrime, searchFinds, books];
  const body = (await (await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=1`)).json()) as { matches: unknown[] };
  assert.equal(body.matches.length, 1);
  assert.equal(
    calls.some((call) => call.url.includes('bk0000000002')),
    false,
  );
});

test('skips AudiobookDB for queries it would refuse', async () => {
  const body = (await (await fetch(`${base}/search?query=ab`)).json()) as { matches: unknown[] };
  assert.deepEqual(body.matches, []);
  assert.equal(calls.length, 0);
});

test('looks a release up with its book', async () => {
  routes = [(call) => (call.url === `${API}/releases/rl0000000001` ? { body: fixture('release.json') } : undefined), books];
  const res = await fetch(`${base}/book/rl0000000001`);
  const match = (await res.json()) as Record<string, unknown>;
  assert.equal(res.status, 200);
  assert.equal(match.providerId, 'rl0000000001');
  assert.equal(match.title, 'The Quiet Orchard');
  assert.deepEqual(match.narrators, ['Nadia Cole']);
  assert.deepEqual(match.authors, ['Mara Ellison', 'Theo Grant']);
});

test('answers 404 for a release AudiobookDB no longer has', async () => {
  const res = await fetch(`${base}/book/rl0000000404`);
  assert.equal(res.status, 404);
});

test('refuses ids that are not AudiobookDB ids without calling it', async () => {
  const res = await fetch(`${base}/book/..%2Fadmin`);
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
});

test('passes on rate limits with their wait', async () => {
  routes = [() => ({ status: 429, body: {}, headers: { 'Retry-After': '42' } })];
  const res = await fetch(`${base}/book/rl0000000001`);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('retry-after'), '42');
});

test('reports a refused key as an authorization failure', async () => {
  routes = [() => ({ status: 401, body: {} })];
  const res = await fetch(`${base}/book/rl0000000001`, { headers: { Authorization: 'Bearer wrong' } });
  assert.equal(res.status, 401);
});

test('reports other AudiobookDB failures as a bad gateway', async () => {
  routes = [() => ({ status: 500, body: {} })];
  const res = await fetch(`${base}/book/rl0000000001`);
  assert.equal(res.status, 502);
});

test('keeps searches and keys out of the log', async () => {
  routes = [searchFinds, books];
  await fetch(`${base}/search?query=Secret%20Title&limit=1`, { headers: { Authorization: 'Bearer hidden-key' } });
  assert.ok(logs.length > 0);
  assert.ok(logs.every((line) => !line.includes('Secret') && !line.includes('hidden-key')));
});

test('still reports a rate limit after some matches were found', async () => {
  routes = [
    csrfPrime,
    searchFinds,
    (call) => (call.url.includes('bk0000000002') ? { status: 429, body: {}, headers: { 'Retry-After': '42' } } : undefined),
    books,
  ];
  const res = await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=10`);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('retry-after'), '42');
});

test('returns what it has, marked partial, when a later book fails', async () => {
  routes = [csrfPrime, searchFinds, (call) => (call.url.includes('bk0000000002') ? { status: 500, body: {} } : undefined), books];
  const body = (await (await fetch(`${base}/search?query=The%20Quiet%20Orchard&limit=10`)).json()) as { matches: unknown[]; partial?: boolean };
  assert.equal(body.matches.length, 2);
  assert.equal(body.partial, true);
});

test('treats a book answer that is not a record as a failure', async () => {
  routes = [(call) => (call.url === `${API}/releases/rl0000000001` ? { body: [] } : undefined)];
  const res = await fetch(`${base}/book/rl0000000001`);
  assert.equal(res.status, 502);
});

test('uses the first of several authors for the filter', () => {
  assert.equal(primaryAuthor('Mara Ellison, Theo Grant'), 'Mara Ellison');
  assert.equal(primaryAuthor('Mara Ellison & Theo Grant'), 'Mara Ellison');
  assert.equal(primaryAuthor('  '), null);
  assert.equal(primaryAuthor(null), null);
});
