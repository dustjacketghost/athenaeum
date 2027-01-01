import { isSameMainTitle, isSamePlaceholderTitle } from './same-book-title';

describe('isSamePlaceholderTitle', () => {
  it.each([
    ['Untitled Thursday Murder Club 6', 'Untitled TTMC 6: A Thursday Murder Club Mystery', undefined],
    ['Untitled Thursday Murder Club 6', 'Untitled Osman Book 6', 'A Thursday Murder Club Mystery'],
    ['Untitled 4', 'Untitled Pages & Co. 4', undefined],
  ])('reads "%s" and "%s" as one book', (wanted, listed, series) => {
    expect(isSamePlaceholderTitle(wanted, listed, series)).toBe(true);
  });

  it.each([
    ['another number', 'Untitled Thursday Murder Club 6', 'Untitled TTMC 7: A Thursday Murder Club Mystery'],
    ['another series', 'Untitled Thursday Murder Club 6', 'Untitled We Solve Murders 6'],
    ['no number to go by', 'Untitled', 'Untitled Thriller'],
    ['a book that has its name', 'Untitled Thursday Murder Club 6', 'The Impossible Fortune: A Thursday Murder Club Mystery 6'],
    ['a wanted book that has its name', 'The Last Line 6', 'Untitled 6'],
  ])('tells them apart: %s', (_why, wanted, listed) => {
    expect(isSamePlaceholderTitle(wanted, listed)).toBe(false);
  });
});

it('compares main titles without their subtitles', () => {
  expect(isSameMainTitle('The Divine Shadow', 'The Divine Shadow: A Novel')).toBe(true);
  expect(isSameMainTitle('The Divine Shadow', 'A Different Book')).toBe(false);
});
