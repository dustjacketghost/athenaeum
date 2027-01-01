import { foldTextForComparison, mainTitlePart, normalizeTitleText, symmetricTitleSimilarity } from './title-match';

/** Below this the result is likely another book with a similar name. */
const MIN_TITLE_SIMILARITY = 0.85;
const PLACEHOLDER_START = /^untitled\b/;
const PLACEHOLDER_FILLER = new Set(['untitled', 'the', 'a', 'an', 'book', 'novel']);

/** Whether the main titles nearly agree. */
export function isSameMainTitle(left: string, right: string): boolean {
  return symmetricTitleSimilarity(mainTitlePart(left), mainTitlePart(right)) >= MIN_TITLE_SIMILARITY;
}

/**
 * Before a book is named, every shop makes up its own stand-in: "Untitled Thursday Murder Club 6" in
 * one is "Untitled TTMC 6: A Thursday Murder Club Mystery" in another. Two stand-ins are the same book
 * when their number agrees and the listing mentions everything else the wanted one says. Only safe
 * together with an author match, and never without a number.
 */
export function isSamePlaceholderTitle(wanted: string, listed: string, listedSeries?: string): boolean {
  const wantedTitle = normalizeTitleText(wanted);
  const listedTitle = normalizeTitleText(listed);
  if (!PLACEHOLDER_START.test(wantedTitle) || !PLACEHOLDER_START.test(listedTitle)) return false;
  const number = lastNumber(mainTitlePart(wanted));
  if (number === undefined || number !== lastNumber(mainTitlePart(listed))) return false;
  const known = new Set(`${listedTitle} ${normalizeTitleText(listedSeries ?? '')}`.split(' '));
  return wantedTitle.split(' ').every((word) => PLACEHOLDER_FILLER.has(word) || known.has(word));
}

export function authorNameKey(name: string): string {
  return foldTextForComparison(name).replace(/[^a-z0-9]/g, '');
}

function lastNumber(title: string): number | undefined {
  const last = normalizeTitleText(title)
    .split(' ')
    .findLast((word) => /^\d+$/.test(word));
  return last === undefined ? undefined : Number(last);
}
