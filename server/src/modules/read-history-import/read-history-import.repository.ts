import { Inject, Injectable } from '@nestjs/common';
import { isAudioFormat } from '@bookorbit/types';
import type { ContentFilterRules, ReadStatus } from '@bookorbit/types';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { ReadHistoryLocalBook } from './read-history-import.types';

@Injectable()
export class ReadHistoryImportRepository {
  constructor(@Inject(DB) private readonly db: NodePgDatabase<typeof schema>) {}

  async findCandidateBooks(userId: number, accessibleLibraryIds: number[], contentFilters?: ContentFilterRules): Promise<ReadHistoryLocalBook[]> {
    if (accessibleLibraryIds.length === 0) return [];

    const contentFilterClauses = contentFilters ? buildContentFilterClauses(contentFilters, this.db) : [];
    const maxProgressSq = this.db
      .select({
        bookId: schema.bookFiles.bookId,
        maxProgress: sql<number>`max(${schema.readingProgress.percentage})`.as('rh_import_max_progress'),
      })
      .from(schema.bookFiles)
      .innerJoin(schema.readingProgress, and(eq(schema.readingProgress.bookFileId, schema.bookFiles.id), eq(schema.readingProgress.userId, userId)))
      .groupBy(schema.bookFiles.bookId)
      .as('rh_import_max_progress_sq');

    const rows = await this.db
      .select({
        bookId: schema.books.id,
        primaryFileId: schema.books.primaryFileId,
        primaryFileFormat: schema.bookFiles.format,
        title: schema.bookMetadata.title,
        isbn13: schema.bookMetadata.isbn13,
        isbn10: schema.bookMetadata.isbn10,
        audibleId: schema.bookMetadata.audibleId,
        authorsCsv: sql<string>`coalesce(string_agg(${schema.authors.name}, '||' order by ${schema.bookAuthors.displayOrder}, ${schema.bookAuthors.authorId}), '')`,
        status: schema.userBookStatus.status,
        startedAt: schema.userBookStatus.startedAt,
        finishedAt: schema.userBookStatus.finishedAt,
        readingProgress: maxProgressSq.maxProgress,
        audioProgress: schema.audiobookProgress.percentage,
        rating: schema.userBookRatings.rating,
      })
      .from(schema.books)
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, schema.books.id))
      .leftJoin(schema.bookAuthors, eq(schema.bookAuthors.bookId, schema.books.id))
      .leftJoin(schema.authors, eq(schema.authors.id, schema.bookAuthors.authorId))
      .leftJoin(schema.userBookStatus, and(eq(schema.userBookStatus.bookId, schema.books.id), eq(schema.userBookStatus.userId, userId)))
      .leftJoin(schema.userBookRatings, and(eq(schema.userBookRatings.bookId, schema.books.id), eq(schema.userBookRatings.userId, userId)))
      .leftJoin(schema.audiobookProgress, and(eq(schema.audiobookProgress.bookId, schema.books.id), eq(schema.audiobookProgress.userId, userId)))
      .leftJoin(schema.bookFiles, eq(schema.bookFiles.id, schema.books.primaryFileId))
      .leftJoin(maxProgressSq, eq(maxProgressSq.bookId, schema.books.id))
      .where(and(inArray(schema.books.libraryId, accessibleLibraryIds), eq(schema.books.status, 'present'), ...contentFilterClauses))
      .groupBy(
        schema.books.id,
        schema.books.primaryFileId,
        schema.bookFiles.format,
        schema.bookMetadata.title,
        schema.bookMetadata.isbn13,
        schema.bookMetadata.isbn10,
        schema.bookMetadata.audibleId,
        schema.userBookStatus.status,
        schema.userBookStatus.startedAt,
        schema.userBookStatus.finishedAt,
        maxProgressSq.maxProgress,
        schema.audiobookProgress.percentage,
        schema.userBookRatings.rating,
      );

    return rows.map(({ authorsCsv, readingProgress, audioProgress, ...row }) => ({
      ...row,
      hardcoverMetadataId: null,
      authors: authorsCsv ? authorsCsv.split('||').filter((author) => author.length > 0) : [],
      status: row.status as ReadStatus | null,
      progress: row.primaryFileFormat && isAudioFormat(row.primaryFileFormat) ? audioProgress : readingProgress,
    }));
  }

  /** Seeds ebook progress only where this reader has none, so a position already in BookOrbit always wins. */
  async seedEbookProgress(userId: number, bookFileId: number, percentage: number): Promise<boolean> {
    const now = new Date();
    const value = Math.max(0, Math.min(100, percentage));
    const [row] = await this.db
      .insert(schema.readingProgress)
      .values({ userId, bookFileId, cfi: null, pageNumber: null, percentage: value, positionSeconds: null, updatedAt: now })
      .onConflictDoUpdate({
        target: [schema.readingProgress.bookFileId, schema.readingProgress.userId],
        setWhere: sql`${schema.readingProgress.percentage} <= 0`,
        set: { cfi: null, pageNumber: null, percentage: value, positionSeconds: null, savedFrom: null, updatedAt: now },
      })
      .returning({ bookFileId: schema.readingProgress.bookFileId });
    return row != null;
  }
}
