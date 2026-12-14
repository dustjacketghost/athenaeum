import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  NotificationType,
  type BookExplicitInfo,
  type BulkSetExplicitResult,
  type ContentFilterRules,
  type ExplicitListCheckResult,
} from '@bookorbit/types';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { BulkSelectionDto } from '../../common/dto/bulk-selection.dto';
import { LibraryScopeService } from '../../common/library-scope/library-scope.service';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { BookExplicitFlagRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { BookFolderFilesService } from '../file-write/folder-files/book-folder-files.service';
import { NotificationService } from '../notification/notification.service';
import { ExplicitContentRepository, type ScannedBookFile } from './explicit-content.repository';

/** Notification titles hold 255 characters; the rest of the title text takes 27. */
const TITLE_ROOM = 200;
const REVIEW_BATCH = 500;

function toInfo(row: BookExplicitFlagRow | null): BookExplicitInfo {
  return {
    explicit: row?.explicit ?? false,
    source: row?.source ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

/**
 * Fork. Whether a book has explicit sexual content. People who may not see it have it hidden by
 * their content filters (`hideExplicit`); this service only keeps the flag and who set it.
 */
@Injectable()
export class ExplicitContentService {
  private readonly logger = new Logger(ExplicitContentService.name);

  constructor(
    private readonly repository: ExplicitContentRepository,
    private readonly books: BookService,
    private readonly folderFiles: BookFolderFilesService,
    private readonly notifications: NotificationService,
    private readonly bookChanges: BookChangesService,
    private readonly libraryScope: LibraryScopeService,
  ) {}

  async info(bookId: number, user: RequestUser): Promise<BookExplicitInfo> {
    await this.books.verifyBookAccess(bookId, user);
    return toInfo(await this.repository.find(bookId));
  }

  /** The file whose scan marked the book, so the review shows that scan's scenes. */
  flaggedFile(bookId: number): Promise<number | null> {
    return this.repository.flaggedFile(bookId);
  }

  /** A person's choice, which later scans leave alone. */
  async set(bookId: number, explicit: boolean, user: RequestUser): Promise<BookExplicitInfo> {
    await this.books.verifyBookAccess(bookId, user, 'editor');
    const row = await this.repository.setManual(bookId, explicit);
    this.bookChanges.notify({ bookIds: [bookId] });
    this.folderFiles.schedule(bookId);
    this.logger.log(`[explicit.set] [end] bookId=${bookId} userId=${user.id} explicit=${explicit} - explicit flag set`);
    return toInfo(row);
  }

  /** The same choice for every selected book the person can edit, as if each was ticked by hand. */
  async setMany(selection: BulkSelectionDto, explicit: boolean, user: RequestUser): Promise<BulkSetExplicitResult> {
    const startedAt = Date.now();
    const bookIds = await this.books.resolveSelectionToIds(selection, user, 'editor');
    const visible = await this.repository.visibleIds(bookIds, contentFiltersOf(user));
    if (bookIds.some((bookId) => !visible.has(bookId))) throw new NotFoundException('One or more books were not found');
    this.logger.log(`[explicit.bulk_set] [start] userId=${user.id} books=${bookIds.length} explicit=${explicit} - bulk explicit change started`);
    try {
      const changed = await this.repository.setManualMany(bookIds, explicit);
      for (const bookId of changed) this.folderFiles.schedule(bookId);
      if (changed.length > 0) this.bookChanges.notify({ bookIds: changed });
      this.logger.log(
        `[explicit.bulk_set] [end] userId=${user.id} books=${bookIds.length} explicit=${explicit} durationMs=${Date.now() - startedAt} changed=${changed.length} - bulk explicit change completed`,
      );
      return { changed: changed.length };
    } catch (error) {
      this.logger.error(
        `[explicit.bulk_set] [fail] userId=${user.id} books=${bookIds.length} explicit=${explicit} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - bulk explicit change failed`,
      );
      throw error;
    }
  }

  /** Which listed ids are books the person can edit, in the list's order, and which are not. */
  async checkList(bookIds: readonly number[], user: RequestUser): Promise<ExplicitListCheckResult> {
    const editable = new Set(await this.libraryScope.editableIds(user));
    const rows = await this.repository.listMatches(bookIds, contentFiltersOf(user));
    const byId = new Map(rows.filter((row) => editable.has(row.libraryId)).map((row) => [row.bookId, row]));
    const found: ExplicitListCheckResult['found'] = [];
    const missing: number[] = [];
    for (const bookId of new Set(bookIds)) {
      const row = byId.get(bookId);
      if (row) found.push({ bookId, title: row.title, explicit: row.explicit });
      else missing.push(bookId);
    }
    return { found, missing };
  }

  /** Marks the books whose files a scan found scenes in, unless someone already decided. */
  async markScanned(files: readonly ScannedBookFile[]): Promise<number[]> {
    const marked = await this.repository.markScanned(files);
    for (const bookId of marked) this.folderFiles.schedule(bookId);
    if (marked.length > 0) {
      this.bookChanges.notify({ bookIds: marked });
      this.logger.log(`[explicit.mark_scanned] [end] files=${files.length} marked=${marked.length} - books marked explicit by scene skip`);
      await this.askForReview(marked);
    }
    return marked;
  }

  /** Tells the admins each newly marked book is waiting to be checked. A failed notice leaves the mark. */
  private async askForReview(bookIds: readonly number[]): Promise<void> {
    for (let at = 0; at < bookIds.length; at += REVIEW_BATCH) {
      const batch = bookIds.slice(at, at + REVIEW_BATCH);
      let titles = new Map<number, string | null>();
      try {
        titles = await this.repository.titles(batch);
      } catch (error) {
        this.logReviewFailure(batch.length, error);
      }
      for (const bookId of batch) {
        const bookTitle = titles.get(bookId)?.trim() || `Book ${bookId}`;
        try {
          const userIds = await this.repository.reviewers(bookId);
          if (userIds.length === 0) continue;
          await this.notifications.notify({
            type: NotificationType.ExplicitNeedsReview,
            title: `Check the explicit flag on ${shorten(bookTitle, TITLE_ROOM)}`,
            message: 'Scene skip found explicit scenes and marked it explicit. Open Edit Metadata to keep or remove the flag.',
            actionUrl: `/book/${bookId}?tab=edit`,
            meta: { bookId, bookTitle },
            scope: { kind: 'users', userIds },
          });
        } catch (error) {
          this.logReviewFailure(1, error, bookId);
        }
      }
    }
  }

  private logReviewFailure(books: number, error: unknown, bookId?: number): void {
    this.logger.warn(
      `[explicit.review_notice] [fail] ${bookId === undefined ? '' : `bookId=${bookId} `}books=${books} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - review notice not sent`,
    );
  }
}

/** Superusers see every book; everyone else only what their content filters allow. */
function contentFiltersOf(user: RequestUser): ContentFilterRules | null {
  return user.isSuperuser ? null : (user.contentFilters ?? null);
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 3).trimEnd()}...`;
}
