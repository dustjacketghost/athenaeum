import type { BookMetadataLockField } from '@bookorbit/types';

import { parsePublishedYear } from './published-date.utils';

interface PublishedFields {
  publishedDate?: string | null;
  publishedYear?: number | null;
  originalPublishedYear?: number | null;
  lockedFields?: readonly BookMetadataLockField[] | null;
}

/** Fork: a book with no first year of its own takes its published year. A locked blank stays blank. */
export function firstPublishedYearOf(meta: PublishedFields): number | null {
  const own = parsePublishedYear(meta.originalPublishedYear);
  if (own !== undefined) return own;
  if (meta.lockedFields?.includes('originalPublishedYear')) return null;
  return parsePublishedYear(meta.publishedDate) ?? parsePublishedYear(meta.publishedYear) ?? null;
}
