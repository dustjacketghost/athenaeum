import { Injectable, Logger } from '@nestjs/common';
import type { BookDockMetadata, BookMetadataLockField, CustomMetadataBookValueInput } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AgeGroupsService } from '../age-groups/age-groups.service';
import { BookMetadataLockService } from '../book-metadata-lock/book-metadata-lock.service';
import { BookService } from '../book/book.service';
import { CustomMetadataService } from '../custom-metadata/custom-metadata.service';
import { ExplicitContentService } from '../explicit-content/explicit-content.service';
import { normalizeBookDockMetadata } from './book-dock-metadata.utils';

type ExtrasStep = 'explicit' | 'age_group' | 'rating' | 'custom_metadata' | 'locks';

/**
 * Fork: gives a filed book what was set for it in the Book Dock beyond its metadata: the explicit
 * flag, age group, the star rating of the person who gave it, custom field values and field locks.
 *
 * A new book takes all of them. A file joining a book already on the shelf only fills what that book
 * is missing, the same rule its metadata follows, and adds its locks to the book's own. Each step
 * stands alone and never throws: the book is already filed, so a failed step is logged and skipped.
 */
@Injectable()
export class BookDockExtrasService {
  private readonly logger = new Logger(BookDockExtrasService.name);

  constructor(
    private readonly explicitContent: ExplicitContentService,
    private readonly ageGroups: AgeGroupsService,
    private readonly books: BookService,
    private readonly customMetadata: CustomMetadataService,
    private readonly locks: BookMetadataLockService,
  ) {}

  /**
   * `mayEditMetadata`: the filer could have made these choices in the library editor. Without it, a
   * new book can still be marked explicit, but not marked "not explicit", which would hold off the
   * scan's own finding.
   */
  async apply(bookId: number, libraryId: number, selected: unknown, joined: boolean, mayEditMetadata = false): Promise<void> {
    const extras = normalizeBookDockMetadata(selected);
    if (!extras || !hasExtras(extras)) return;
    const event = 'book_dock.apply_extras';
    const startedAt = Date.now();
    const applied: ExtrasStep[] = [];
    const failed: ExtrasStep[] = [];
    const run = async (step: ExtrasStep, work: () => Promise<boolean>) => {
      try {
        if (await work()) applied.push(step);
      } catch (error) {
        failed.push(step);
        const err = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `[${event}] [fail] bookId=${bookId} step=${step} durationMs=${Date.now() - startedAt} errorClass=${err.constructor.name} error="${sanitizeLogValue(err.message)}" - Book Dock extra skipped`,
        );
      }
    };

    await run('explicit', () => this.applyExplicit(bookId, extras.explicit, joined, mayEditMetadata));
    await run('age_group', () => this.applyAgeGroup(bookId, extras.ageGroupId, joined));
    await run('rating', () => this.applyRating(bookId, extras.rating, extras.ratingUserId, joined));
    await run('custom_metadata', () => this.applyCustomMetadata(bookId, libraryId, extras.customMetadata, joined));
    // Last, so a locked rating or field does not stop this file's own choices above.
    await run('locks', () => this.applyLocks(bookId, extras.lockedFields, joined));

    this.logger.log(
      `[${event}] [end] bookId=${bookId} libraryId=${libraryId} joined=${joined} durationMs=${Date.now() - startedAt} applied=${applied.join(',') || 'none'} failed=${failed.length} - Book Dock extras applied`,
    );
  }

  private async applyExplicit(bookId: number, explicit: boolean | null | undefined, joined: boolean, mayEditMetadata: boolean): Promise<boolean> {
    if (explicit == null || (!explicit && (joined || !mayEditMetadata))) return false;
    await this.explicitContent.setFromBookDock(bookId, explicit);
    return true;
  }

  private async applyAgeGroup(bookId: number, ageGroupId: number | null | undefined, joined: boolean): Promise<boolean> {
    if (ageGroupId == null) return false;
    await this.ageGroups.setFromBookDock(bookId, ageGroupId, joined);
    return true;
  }

  private async applyRating(bookId: number, rating: number | null | undefined, userId: number | null | undefined, joined: boolean): Promise<boolean> {
    if (rating == null || userId == null) return false;
    await this.books.setPersonalRatingFromBookDock(bookId, rating, userId, joined);
    return true;
  }

  private async applyCustomMetadata(
    bookId: number,
    libraryId: number,
    values: CustomMetadataBookValueInput[] | null | undefined,
    joined: boolean,
  ): Promise<boolean> {
    const given = (values ?? []).filter((value) => value.value !== null && value.value !== '');
    if (given.length === 0) return false;
    const current = await this.customMetadata.getBookValues(bookId, libraryId);
    const enabled = new Map(current.map((field) => [field.fieldId, field]));
    const writable = given.filter((value) => {
      const field = enabled.get(value.fieldId);
      return field !== undefined && (!joined || field.value === null);
    });
    if (writable.length === 0) return false;
    await this.customMetadata.updateBookValues(bookId, libraryId, writable);
    return true;
  }

  private async applyLocks(bookId: number, lockedFields: BookMetadataLockField[] | null | undefined, joined: boolean): Promise<boolean> {
    if (!lockedFields || lockedFields.length === 0) return false;
    const existing = joined ? await this.locks.getLockedFields(bookId) : [];
    await this.locks.replaceLockedFields(bookId, [...new Set([...existing, ...lockedFields])]);
    return true;
  }
}

function hasExtras(meta: BookDockMetadata): boolean {
  return (
    meta.explicit != null ||
    meta.ageGroupId != null ||
    meta.rating != null ||
    (meta.customMetadata?.length ?? 0) > 0 ||
    (meta.lockedFields?.length ?? 0) > 0
  );
}
