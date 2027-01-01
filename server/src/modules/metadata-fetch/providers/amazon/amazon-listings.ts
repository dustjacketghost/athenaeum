import * as cheerio from 'cheerio';

import { authorNameKey, isSameMainTitle, isSamePlaceholderTitle } from '../../../../common/text-match/same-book-title';
import { parsePublishedDateKey } from '../../../../common/utils/published-date.utils';

/** One book as Amazon's results page shows it. The date and cover belong to `asin`, the edition on show. */
export interface AmazonListing {
  asin: string;
  kindleAsin?: string;
  fullTitle: string;
  authors: string[];
  /** The page names only the first few authors and ends the list with "et al." */
  moreAuthors: boolean;
  seriesName?: string;
  publishedDate?: string;
  coverUrl?: string;
}

/** Fork: everything a results page says about its books, without opening a page for each. */
export function readListings(html: string): AmazonListing[] {
  const $ = cheerio.load(html);
  const listings: AmazonListing[] = [];
  $('div[data-component-type="s-search-result"]').each((_, element) => {
    const card = $(element);
    const heading = card.find('[data-cy=title-recipe]');
    const asin = card.attr('data-asin') ?? '';
    const fullTitle = heading.find('h2').last().text().replace(/\s+/g, ' ').trim();
    if (asin.length !== 10 || !fullTitle || /^sponsored/i.test(heading.text().trim())) return;

    const kindleHref = card
      .find('a[href*="/dp/"]')
      .filter((_, link) => /^kindle\b/i.test($(link).text().trim()))
      .first()
      .attr('href');
    // "Book 6 of 6: A Series | by An Author and Another | Sep 14, 2027", with any part missing.
    const parts = heading
      .find('.a-row .a-row')
      .first()
      .text()
      .split('|')
      .map((part) => part.replace(/\s+/g, ' ').trim());
    const byline = parts.find((part) => /^by /i.test(part))?.slice(3) ?? '';
    listings.push({
      asin,
      kindleAsin: kindleHref && /\/dp\/([A-Z0-9]{10})/i.exec(kindleHref)?.[1],
      fullTitle,
      authors: byline
        .replace(/,?\s*et al\.?$/i, '')
        .split(/,\s*(?:and\s+)?|\s+and\s+/)
        .map((name) => name.trim())
        .filter(Boolean),
      moreAuthors: /\bet al\.?$/i.test(byline),
      seriesName: parts.map((part) => /^(?:book \d+(?:\.\d+)? of \d+|part of):\s*(.+)$/i.exec(part)?.[1]).find(Boolean),
      publishedDate: parts.map((part) => parsePublishedDateKey(part)).find(Boolean),
      coverUrl: coverOf(card.find('img.s-image').first().attr('src')),
    });
  });
  return listings;
}

export function isListingOf(listing: AmazonListing, title: string, author: string | undefined): boolean {
  if (!isSameMainTitle(title, listing.fullTitle) && !isSamePlaceholderTitle(title, listing.fullTitle, listing.seriesName)) return false;
  if (!author || listing.moreAuthors) return true;
  const wanted = authorNameKey(author);
  return listing.authors.some((name) => authorNameKey(name) === wanted);
}

/** A .gif is Amazon's "no image available" picture. Dropping the size part gives the full-size cover. */
function coverOf(src: string | undefined): string | undefined {
  return src && !/\.gif$/i.test(src) ? src.replace(/\._[^/]+_\./, '.') : undefined;
}
