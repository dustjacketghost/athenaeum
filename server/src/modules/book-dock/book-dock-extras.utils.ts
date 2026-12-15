import { BOOK_METADATA_LOCK_FIELDS, type BookDockMetadata, type BookMetadataLockField, type CustomMetadataBookValueInput } from '@bookorbit/types';

const LOCK_FIELDS = new Set<string>(BOOK_METADATA_LOCK_FIELDS);

/** Fork: the Book Dock extras of a stored metadata record, kept only where they have a usable shape. */
export function copyDockExtras(source: Record<string, unknown>, target: BookDockMetadata): void {
  if (source.explicit === null || typeof source.explicit === 'boolean') target.explicit = source.explicit;
  if (source.ageGroupId === null || isPositiveInteger(source.ageGroupId)) target.ageGroupId = source.ageGroupId;
  if (source.rating === null || (isPositiveInteger(source.rating) && source.rating <= 5)) target.rating = source.rating;
  if (source.ratingUserId === null || isPositiveInteger(source.ratingUserId)) target.ratingUserId = source.ratingUserId;
  if (source.customMetadata === null) target.customMetadata = null;
  else if (Array.isArray(source.customMetadata)) target.customMetadata = source.customMetadata.flatMap(toCustomValue);
  if (source.coverUploaded === true) target.coverUploaded = true;
  if (source.lockedFields === null) target.lockedFields = null;
  else if (Array.isArray(source.lockedFields)) {
    target.lockedFields = [...new Set(source.lockedFields.filter((field): field is BookMetadataLockField => LOCK_FIELDS.has(field as string)))];
  }
}

function toCustomValue(value: unknown): CustomMetadataBookValueInput[] {
  if (typeof value !== 'object' || value === null) return [];
  const { fieldId, value: raw } = value as Record<string, unknown>;
  if (!isPositiveInteger(fieldId)) return [];
  if (raw === null || typeof raw === 'string' || typeof raw === 'boolean' || (typeof raw === 'number' && Number.isFinite(raw))) {
    return [{ fieldId, value: raw }];
  }
  return [];
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Fork: a star rating belongs to the person who gave it. An unchanged rating keeps its owner, so
 * someone else editing other fields does not take it over.
 */
export function withRatingOwner(next: BookDockMetadata, previous: BookDockMetadata | null, userId: number): BookDockMetadata {
  if (next.rating == null) {
    const rest = { ...next };
    delete rest.ratingUserId;
    return next.rating === null ? { ...rest, ratingUserId: null } : rest;
  }
  const unchanged = previous?.rating === next.rating && previous.ratingUserId != null;
  return { ...next, ratingUserId: unchanged ? previous.ratingUserId : userId };
}
