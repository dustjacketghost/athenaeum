/** Fork: Audible sells square covers from Amazon's image host; every other site's are book covers. */
export function releaseCoverShape(coverUrl: string | null): 'square' | 'portrait' {
  return coverUrl?.startsWith('https://m.media-amazon.com/images/I/') ? 'square' : 'portrait';
}
