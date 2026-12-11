import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Permission, type BookExplicitInfo } from '@bookorbit/types';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { BookExplicitFlagRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { BookFolderFilesService } from '../file-write/folder-files/book-folder-files.service';
import { NotificationService } from '../notification/notification.service';
import { ExplicitContentRepository, type ScannedBookFile } from './explicit-content.repository';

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
  ) {}

  async info(bookId: number, user: RequestUser): Promise<BookExplicitInfo> {
    await this.books.verifyBookAccess(bookId, user);
    return toInfo(await this.repository.find(bookId));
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
    try {
      const titles = await this.repository.titles(bookIds);
      for (const bookId of bookIds) {
        const bookTitle = titles.get(bookId)?.trim() || `Book ${bookId}`;
        await this.notifications.notify({
          type: NotificationType.ExplicitNeedsReview,
          title: `Check the explicit flag on ${bookTitle}`,
          message: 'Scene skip found explicit scenes and marked it explicit. Open Edit Metadata to keep or remove the flag.',
          actionUrl: `/book/${bookId}?tab=edit`,
          meta: { bookId, bookTitle },
          scope: { kind: 'permission', permission: Permission.ManageMetadataConfig },
        });
      }
    } catch (error) {
      this.logger.warn(
        `[explicit.review_notice] [fail] books=${bookIds.length} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - review notice not sent`,
      );
    }
  }
}
