import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadConfig } from '../src/config.ts';

test('refuses a plain-http AudiobookDB address', () => {
  assert.throws(() => loadConfig({ AUDIOBOOKDB_API_URL: 'http://api.audiobookdb.org/api' }), /https/);
});

test('defaults to AudiobookDB over https', () => {
  assert.equal(loadConfig({}).apiUrl, 'https://api.audiobookdb.org/api');
});
