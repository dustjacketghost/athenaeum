import type { SourceRelease } from './release-merge';

/** Fork: Audible sells square covers from Amazon's image host; every other site's are book covers. */
export function releaseCoverShape(coverUrl: string | null): 'square' | 'portrait' {
  return coverUrl?.startsWith('https://m.media-amazon.com/images/I/') ? 'square' : 'portrait';
}

/**
 * Fork: the book's cover in the other shape, from the sites that reported it. The list keeps one
 * cover per book, so this is where a book with both formats finds its second one.
 */
export function otherReleaseCover(coverUrl: string | null, sources: unknown): string | null {
  if (!coverUrl || !Array.isArray(sources)) return null;
  const shape = releaseCoverShape(coverUrl);
  const covers = (sources as Partial<SourceRelease>[]).map((source) => source.coverUrl);
  return covers.find((url) => !!url && releaseCoverShape(url) !== shape) ?? null;
}
