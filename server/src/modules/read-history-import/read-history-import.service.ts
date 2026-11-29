import { isAudioFormat } from '@bookorbit/types';
import type {
  AudiobookshelfHistoryImportPayload,
  ReadHistoryImportPreview,
  ReadHistoryImportResult,
  ReadHistoryImportRow,
  ReadHistoryImportSource,
  StorygraphHistoryImportPayload,
} from '@bookorbit/types';
import { Injectable, Logger } from '@nestjs/common';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AudiobookService } from '../audiobook/audiobook.service';
import { BookService } from '../book/book.service';
import { LibraryService } from '../library/library.service';
import { ReadingAttemptService } from '../user-book-status/reading-attempt.service';
import { UserBookStatusService } from '../user-book-status/user-book-status.service';
import { fetchAudiobookshelfHistory } from './audiobookshelf-history.source';
import { ReadHistoryImportPlanner, summarize } from './read-history-import.planner';
import { ReadHistoryImportRepository } from './read-history-import.repository';
import type { ExternalReadRecord, ReadHistoryLocalBook } from './read-history-import.types';
import { parseStorygraphExport } from './storygraph-csv.parser';

interface Plan {
  preview: ReadHistoryImportPreview;
  records: Map<string, ExternalReadRecord>;
  books: Map<number, ReadHistoryLocalBook>;
}

@Injectable()
export class ReadHistoryImportService {
  private readonly logger = new Logger(ReadHistoryImportService.name);

  constructor(
    private readonly repo: ReadHistoryImportRepository,
    private readonly libraryService: LibraryService,
    private readonly userBookStatusService: UserBookStatusService,
    private readonly readingAttempts: ReadingAttemptService,
    private readonly bookService: BookService,
    private readonly audiobookService: AudiobookService,
  ) {}

  previewStorygraph(user: RequestUser, payload: StorygraphHistoryImportPayload): Promise<ReadHistoryImportPreview> {
    return this.preview(user, 'storygraph', () => Promise.resolve(parseStorygraphExport(payload.csv)));
  }

  applyStorygraph(user: RequestUser, payload: StorygraphHistoryImportPayload): Promise<ReadHistoryImportResult> {
    return this.apply(user, 'storygraph', () => Promise.resolve(parseStorygraphExport(payload.csv)), payload.selectedKeys);
  }

  previewAudiobookshelf(user: RequestUser, payload: AudiobookshelfHistoryImportPayload): Promise<ReadHistoryImportPreview> {
    return this.preview(user, 'audiobookshelf', () => fetchAudiobookshelfHistory(payload.serverUrl, payload.apiKey));
  }

  applyAudiobookshelf(user: RequestUser, payload: AudiobookshelfHistoryImportPayload): Promise<ReadHistoryImportResult> {
    return this.apply(user, 'audiobookshelf', () => fetchAudiobookshelfHistory(payload.serverUrl, payload.apiKey), payload.selectedKeys);
  }

  private async preview(
    user: RequestUser,
    source: ReadHistoryImportSource,
    load: () => Promise<ExternalReadRecord[]>,
  ): Promise<ReadHistoryImportPreview> {
    const startedAt = Date.now();
    this.logger.log(`[read_history.import] [start] userId=${user.id} source=${source} mode=preview - read history import preview started`);
    try {
      const { preview } = await this.buildPlan(user, source, await load());
      const { summary } = preview;
      this.logger.log(
        `[read_history.import] [end] userId=${user.id} source=${source} mode=preview durationMs=${Date.now() - startedAt} total=${summary.total} willUpdate=${summary.willUpdate} needsReview=${summary.needsReview} upToDate=${summary.upToDate} unmatched=${summary.unmatched} skipped=${summary.skipped} - read history import preview completed`,
      );
      return preview;
    } catch (err) {
      this.logFailure(user.id, source, 'preview', startedAt, err);
      throw err;
    }
  }

  private async apply(
    user: RequestUser,
    source: ReadHistoryImportSource,
    load: () => Promise<ExternalReadRecord[]>,
    selectedKeys: string[] | undefined,
  ): Promise<ReadHistoryImportResult> {
    const startedAt = Date.now();
    this.logger.log(
      `[read_history.import] [start] userId=${user.id} source=${source} mode=apply selected=${selectedKeys?.length ?? 'default'} - read history import started`,
    );
    try {
      const plan = await this.buildPlan(user, source, await load());
      const selected = selectedKeys ? new Set(selectedKeys) : null;
      const rows = plan.preview.rows.filter((row) =>
        selected ? selected.has(row.key) && (row.outcome === 'will_update' || row.outcome === 'needs_review') : row.outcome === 'will_update',
      );
      const result: ReadHistoryImportResult = { source, applied: 0, statusesApplied: 0, progressApplied: 0, ratingsApplied: 0, failed: 0 };
      const ratings = new Map<number, number[]>();

      await this.readingAttempts.coalesceChanges(async () => {
        for (const row of rows) {
          const record = plan.records.get(row.key)!;
          const book = plan.books.get(row.localBookId!)!;
          try {
            if (row.setsStatus) {
              await this.applyStatus(user, source, row, record);
              result.statusesApplied++;
            }
            if (row.setsProgress && (await this.applyProgress(user, book, record))) result.progressApplied++;
            if (row.setsRating && row.rating !== null) ratings.set(row.rating, [...(ratings.get(row.rating) ?? []), book.bookId]);
            result.applied++;
          } catch (err) {
            result.failed++;
            const errorClass = err instanceof Error ? err.constructor.name : 'Error';
            const error = sanitizeLogValue(err instanceof Error ? err.message : String(err));
            this.logger.warn(
              `[read_history.import] [fail] userId=${user.id} source=${source} bookId=${book.bookId} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${error}" - import row failed`,
            );
          }
        }
      });

      for (const [rating, bookIds] of ratings) {
        await this.bookService.bulkSetRating(bookIds, rating, user);
        result.ratingsApplied += bookIds.length;
      }

      this.logger.log(
        `[read_history.import] [end] userId=${user.id} source=${source} mode=apply durationMs=${Date.now() - startedAt} applied=${result.applied} statuses=${result.statusesApplied} progress=${result.progressApplied} ratings=${result.ratingsApplied} failed=${result.failed} - read history import completed`,
      );
      return result;
    } catch (err) {
      this.logFailure(user.id, source, 'apply', startedAt, err);
      throw err;
    }
  }

  private async buildPlan(user: RequestUser, source: ReadHistoryImportSource, records: ExternalReadRecord[]): Promise<Plan> {
    const libraryIds = await this.libraryService.findAccessibleLibraryIds(user);
    const books = await this.repo.findCandidateBooks(user.id, libraryIds, user.isSuperuser ? undefined : user.contentFilters);
    const rows = await new ReadHistoryImportPlanner(books).plan(records);
    return {
      preview: { source, summary: summarize(rows), rows },
      records: new Map(records.map((record) => [record.key, record])),
      books: new Map(books.map((book) => [book.bookId, book])),
    };
  }

  private async applyStatus(
    user: RequestUser,
    source: ReadHistoryImportSource,
    row: ReadHistoryImportRow,
    record: ExternalReadRecord,
  ): Promise<void> {
    const bookId = row.localBookId!;
    const status = row.importedStatus!;
    if (status === 'read') {
      for (const read of record.reads) {
        if (!read.finishedOn) continue;
        await this.readingAttempts.importExternalRead(user.id, bookId, {
          provider: source,
          externalId: `${record.key}:${read.startedOn ?? ''}:${read.finishedOn}`,
          startedOn: read.startedOn,
          endedOn: read.finishedOn,
        });
      }
    }
    if (status === 'want_to_read') {
      await this.userBookStatusService.updateManual(user.id, bookId, { status });
      return;
    }
    const finishedOn = status === 'read' || status === 'abandoned' ? row.finishedOn : null;
    await this.userBookStatusService.updateManual(
      user.id,
      bookId,
      { status, startedAt: toDate(row.startedOn), finishedAt: toDate(finishedOn) },
      { startedOn: row.startedOn, endedOn: finishedOn },
    );
  }

  private async applyProgress(user: RequestUser, book: ReadHistoryLocalBook, record: ExternalReadRecord): Promise<boolean> {
    if (book.primaryFileFormat && isAudioFormat(book.primaryFileFormat)) {
      if (record.positionSeconds === null) return false;
      return this.audiobookService.importPlaybackPosition(book.bookId, record.positionSeconds, user);
    }
    if (book.primaryFileId === null || record.progressPercent === null) return false;
    return this.repo.seedEbookProgress(user.id, book.primaryFileId, record.progressPercent);
  }

  private logFailure(userId: number, source: ReadHistoryImportSource, mode: string, startedAt: number, err: unknown): void {
    const errorClass = err instanceof Error ? err.constructor.name : 'Error';
    const error = sanitizeLogValue(err instanceof Error ? err.message : String(err));
    this.logger.warn(
      `[read_history.import] [fail] userId=${userId} source=${source} mode=${mode} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${error}" - read history import failed`,
    );
  }
}

function toDate(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}
