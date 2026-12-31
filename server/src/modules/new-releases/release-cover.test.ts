import { otherReleaseCover, releaseCoverShape } from './release-cover';

const SQUARE = 'https://m.media-amazon.com/images/I/513tciz-2uL._SL500_.jpg';
const TALL = 'https://assets.hardcover.app/edition/1/sparrows.jpg';

describe('releaseCoverShape', () => {
  it('takes only Audible covers for square ones', () => {
    expect([SQUARE, TALL, null].map(releaseCoverShape)).toEqual(['square', 'portrait', 'portrait']);
  });
});

describe('otherReleaseCover', () => {
  it('finds the audiobook cover of a book listed under its ebook cover, and the other way round', () => {
    const sources = [
      { source: 'hardcover', mediaKind: 'ebook', coverUrl: TALL },
      { source: 'hardcover', mediaKind: 'audiobook', coverUrl: TALL },
      { source: 'audible', mediaKind: 'audiobook', coverUrl: SQUARE },
    ];
    expect(otherReleaseCover(TALL, sources)).toBe(SQUARE);
    expect(otherReleaseCover(SQUARE, sources)).toBe(TALL);
  });

  it('has none when every site gave the same shape, no cover, or nothing was stored', () => {
    expect(otherReleaseCover(TALL, [{ coverUrl: TALL }, { coverUrl: null }, {}])).toBeNull();
    expect(otherReleaseCover(null, [{ coverUrl: SQUARE }])).toBeNull();
    expect(otherReleaseCover(TALL, null)).toBeNull();
  });
});
