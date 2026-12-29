import { coverPath, coverSourceUrl } from './discover-covers';
import { coverOrigin, storeWork } from './discover-works';

describe('discovery covers', () => {
  it('turns each site image into a token and back to that site only', () => {
    const audible = coverPath('audible', 'https://m.media-amazon.com/images/I/51MPd+vtujL._SL500_.jpg');
    const goodreads = coverPath('goodreads', 'https://i.gr-assets.com/images/S/compressed.photo.goodreads.com/books/1565909496i/35959740._SY75_.jpg');
    expect(audible).toBe('/api/v1/discover/covers/audible/51MPd%2BvtujL');
    expect(goodreads).toBe('/api/v1/discover/covers/goodreads/1565909496i-35959740');
    expect(coverSourceUrl('audible', '51MPd+vtujL')).toBe('https://m.media-amazon.com/images/I/51MPd+vtujL._SL500_.jpg');
    expect(coverSourceUrl('goodreads', '1565909496i-35959740')).toBe(
      'https://i.gr-assets.com/images/S/compressed.photo.goodreads.com/books/1565909496i/35959740._SY475_.jpg',
    );
  });

  it('rejects other hosts, paths and tokens', () => {
    expect(coverPath('audible', 'https://example.org/images/I/51MPd.jpg')).toBeNull();
    expect(coverPath('goodreads', 'https://i.gr-assets.com/images/S/compressed.photo.goodreads.com/nophoto/book/111x148._SX50_.png')).toBeNull();
    expect(coverPath('goodreads', 'https://m.media-amazon.com/images/I/51MPd._SL500_.jpg')).toBeNull();
    expect(coverPath('audible', undefined)).toBeNull();
    expect(coverSourceUrl('goodreads', '51MPd+vtujL')).toBeNull();
    expect(coverSourceUrl('audible', '../secret')).toBeNull();
    expect(coverSourceUrl('goodreads', '1565909496i-35959740/../x')).toBeNull();
  });

  it('finds the address a request can keep behind one of our own covers', () => {
    expect(coverOrigin('/api/v1/discover/covers/audible/51MPd%2BvtujL')).toBe('https://m.media-amazon.com/images/I/51MPd+vtujL._SL500_.jpg');
    expect(coverOrigin('https://example.org/cover.jpg')).toBeNull();
    expect(coverOrigin(null)).toBeNull();
  });

  it('keeps the cover of a saved Coming soon book behind our own address', () => {
    const work = { workKey: 'one|jane', title: 'One', authors: ['Jane'], coverShape: 'square' as const };
    const links = [{ source: 'audible' as const, id: 'B0AUDIO001', url: 'https://www.audible.com/pd/B0AUDIO001' }];
    const audible = storeWork({ ...work, links, coverUrl: 'https://m.media-amazon.com/images/I/51MPd._SL500_.jpg' });
    expect(audible?.coverUrl).toBe('/api/v1/discover/covers/audible/51MPd');
    expect(storeWork({ ...work, links, coverUrl: 'https://example.org/cover.jpg' })?.coverUrl).toBeNull();
  });
});
