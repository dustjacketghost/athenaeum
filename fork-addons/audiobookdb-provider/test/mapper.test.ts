import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { AbdbBook } from '../src/audiobookdb-types.ts';
import { plainText, releasesOf, toProviderBook } from '../src/mapper.ts';

const book = JSON.parse(readFileSync(new URL('./testdata/book.json', import.meta.url), 'utf8')) as AbdbBook;

test('maps a release with its book into a provider match', () => {
  const [first] = releasesOf(book);
  assert.ok(first);
  assert.deepEqual(toProviderBook(book, first), {
    providerId: 'rl0000000001',
    title: 'The Quiet Orchard',
    mediaType: 'audiobook',
    url: 'https://audiobookdb.org/releases/rl0000000001',
    subtitle: 'A Novel',
    authors: ['Mara Ellison', 'Theo Grant'],
    narrators: ['Nadia Cole'],
    description: 'A quiet story & a long summer.\n\nSecond paragraph.\nSame paragraph, new line.',
    publisher: 'Harbor Audio',
    publishedDate: '2021-03-09',
    publishedYear: '2021',
    languageCode: 'en',
    genres: ['Literary Fiction', 'Family Life'],
    series: [{ series: 'Orchard Seasons', sequence: '2' }, { series: 'Valley Stories' }],
    cover: 'https://cdn.audiobookdb.org/def456releasecover/large.jpg',
  });
});

test('reads narrators, publisher and language from each release separately', () => {
  const second = releasesOf(book)[1];
  assert.ok(second);
  const match = toProviderBook(book, second);
  assert.deepEqual(match?.narrators, ['Owen Brooks', 'Iris Moon']);
  assert.equal(match?.publisher, 'Northlight Audio');
  assert.equal(match?.languageCode, 'de');
  assert.equal(match?.cover, 'https://cdn.audiobookdb.org/abc123bookcover/large.jpg');
});

test('keeps each release once and drops releases of another book', () => {
  assert.deepEqual(
    releasesOf(book).map((release) => release.id),
    ['rl0000000001', 'rl0000000002'],
  );
});

test('only trusts covers on the AudiobookDB image host', () => {
  const match = toProviderBook(
    { id: 'b', title: 'T', coverImage: { url: 'https://evil.example/x' }, images: [{ url: 'http://cdn.audiobookdb.org/y' }, { url: 'zz9' }] },
    { id: 'r' },
  );
  assert.equal(match?.cover, 'https://cdn.audiobookdb.org/zz9/large.jpg');
});

test('does not double a size suffix already on the address', () => {
  const match = toProviderBook({ id: 'b', title: 'T', coverImage: { url: 'https://cdn.audiobookdb.org/k/small.jpg' } }, { id: 'r' });
  assert.equal(match?.cover, 'https://cdn.audiobookdb.org/k/large.jpg');
});

test('leaves out what AudiobookDB does not have', () => {
  assert.deepEqual(toProviderBook({ id: 'b', title: 'Bare' }, { id: 'r', releaseDate: 'soon', language: { name: 'Klingon' } }), {
    providerId: 'r',
    title: 'Bare',
    mediaType: 'audiobook',
    url: 'https://audiobookdb.org/releases/r',
  });
});

test('ignores relations that are not lists', () => {
  const odd = { id: 'b', title: 'T', releases: {}, people: 'x', genres: null } as unknown as AbdbBook;
  assert.deepEqual(releasesOf(odd), []);
  assert.deepEqual(toProviderBook(odd, { id: 'r', people: {} } as never)?.authors, undefined);
});

test('needs a release id and a title', () => {
  assert.equal(toProviderBook({ id: 'b', title: 'T' }, {}), null);
  assert.equal(toProviderBook({ id: 'b', title: '  ' }, { id: 'r' }), null);
});

test('turns HTML descriptions into plain text', () => {
  assert.equal(plainText('<div>One &#39;two&#x27;</div>\n\n\n<ul><li>three</li></ul>'), "One 'two'\n\nthree");
  assert.equal(plainText('<p></p>'), undefined);
  assert.equal(plainText('a < b and c > d'), 'a  d');
  assert.equal(plainText('a < b'), 'a < b');
  assert.equal(plainText('Before <a title="1 > 0" data-x=\'<\'>bold</a> after'), 'Before bold after');
  assert.equal(plainText('Hi <scr<b>ipt>alert(1)</script> there'), 'Hi alert(1) there');
  assert.equal(plainText(null), undefined);
});
