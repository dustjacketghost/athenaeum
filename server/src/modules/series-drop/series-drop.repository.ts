import { Inject, Injectable } from '@nestjs/common';
import type { ContentFilterRules, ReadStatus } from '@bookorbit/types';
import { and, asc, eq, gt, inArray, isNull, ne, notExists, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias } from 'drizzle-orm/pg-core';

import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { seriesIndexSortKey, seriesVolumeSortKey } from '../../common/utils/series-index-sql.utils';
import { seriesUnitRank } from '../../common/utils/series-unit.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { books, bookSeries, bookSeriesMemberships, seriesDropBooks, seriesDrops, userBookStatus, users, type SeriesDropRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export type DropTarget = { seriesId: number; seriesName: string };
export type DropCandidate = { dropId: number; userId: number; bookId: number; previousStatus: ReadStatus };
export type DropVisibility = { libraryIds: number[]; contentFilters?: ContentFilterRules };

/** Statuses a drop may replace: the reader has not opened these books. */
const REPLACEABLE: ReadStatus[] = ['unread', 'want_to_read'];
/** Another copy of the abandoned book with one of these means the series goes on in that copy. */
const CARRIED_ON: ReadStatus[] = ['reading', 'rereading', 'on_hold', 'read', 'skimmed'];
/** Given to a later book after the drop, any of these means the reader is back in the series. */
const RESUMED: ReadStatus[] = ['want_to_read', ...CARRIED_ON];

@Injectable()
export class SeriesDropRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * The main series of a book this reader abandoned, unless they have it going in another copy.
   * Books without a number and magazine issues have nothing after them to drop.
   */
  async findTarget(userId: number, bookId: number): Promise<DropTarget | null> {
    const copy = alias(bookSeriesMemberships, 'copy');
    const copyStatus = alias(userBookStatus, 'copy_status');
    const [row] = await this.db
      .select({ seriesId: bookSeries.id, seriesName: bookSeries.name })
      .from(bookSeriesMemberships)
      .innerJoin(bookSeries, eq(bookSeries.id, bookSeriesMemberships.seriesId))
      .innerJoin(userBookStatus, and(eq(userBookStatus.bookId, bookSeriesMemberships.bookId), eq(userBookStatus.userId, userId)))
      .where(
        and(
          eq(bookSeriesMemberships.bookId, bookId),
          eq(bookSeriesMemberships.displayOrder, 0),
          sql`${bookSeriesMemberships.seriesIndex} IS NOT NULL`,
          eq(bookSeries.kind, 'books'),
          eq(userBookStatus.status, 'abandoned'),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(copy)
              .innerJoin(copyStatus, and(eq(copyStatus.bookId, copy.bookId), eq(copyStatus.userId, userId)))
              .where(
                and(
                  eq(copy.seriesId, bookSeriesMemberships.seriesId),
                  samePosition(copy, bookSeriesMemberships),
                  inArray(copyStatus.status, CARRIED_ON),
                ),
              ),
          ),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /**
   * Books administrators abandoned before drops existed. Series they went on with are left out: a
   * same or later book was started at any time, or put on Want to Read after the abandon.
   */
  async findPast(limit: number): Promise<(DropTarget & { userId: number; bookId: number })[]> {
    const later = alias(bookSeriesMemberships, 'later');
    const laterStatus = alias(userBookStatus, 'later_status');
    return this.db
      .select({ userId: userBookStatus.userId, bookId: userBookStatus.bookId, seriesId: bookSeries.id, seriesName: bookSeries.name })
      .from(userBookStatus)
      .innerJoin(users, and(eq(users.id, userBookStatus.userId), eq(users.isSuperuser, true)))
      .innerJoin(bookSeriesMemberships, and(eq(bookSeriesMemberships.bookId, userBookStatus.bookId), eq(bookSeriesMemberships.displayOrder, 0)))
      .innerJoin(bookSeries, and(eq(bookSeries.id, bookSeriesMemberships.seriesId), eq(bookSeries.kind, 'books')))
      .leftJoin(seriesDrops, and(eq(seriesDrops.userId, userBookStatus.userId), eq(seriesDrops.bookId, userBookStatus.bookId)))
      .where(
        and(
          eq(userBookStatus.status, 'abandoned'),
          isNull(seriesDrops.id),
          sql`${bookSeriesMemberships.seriesIndex} IS NOT NULL`,
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(later)
              .innerJoin(laterStatus, and(eq(laterStatus.bookId, later.bookId), eq(laterStatus.userId, userBookStatus.userId)))
              .where(
                and(
                  eq(later.seriesId, bookSeriesMemberships.seriesId),
                  or(isAfter(later, bookSeriesMemberships), samePosition(later, bookSeriesMemberships)),
                  or(
                    inArray(laterStatus.status, CARRIED_ON),
                    and(eq(laterStatus.status, 'want_to_read'), gt(laterStatus.updatedAt, userBookStatus.updatedAt)),
                  ),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(userBookStatus.userId), asc(userBookStatus.bookId))
      .limit(limit);
  }

  async find(userId: number, bookId: number): Promise<SeriesDropRow | null> {
    const [row] = await this.db
      .select()
      .from(seriesDrops)
      .where(and(eq(seriesDrops.userId, userId), eq(seriesDrops.bookId, bookId)))
      .limit(1);
    return row ?? null;
  }

  /** Null when the reader already has a drop for this book. */
  async create(userId: number, bookId: number, seriesId: number): Promise<SeriesDropRow | null> {
    const [row] = await this.db
      .insert(seriesDrops)
      .values({ userId, bookId, seriesId })
      .onConflictDoNothing({ target: [seriesDrops.userId, seriesDrops.bookId] })
      .returning();
    return row ?? null;
  }

  async saveFollow(dropId: number, follow: SeriesDropRow['follow'], wasUnfollowed: boolean): Promise<void> {
    await this.db.update(seriesDrops).set({ follow, wasUnfollowed }).where(eq(seriesDrops.id, dropId));
  }

  /** Unopened books after the abandoned one that no drop has marked yet, for one drop or for all of them. */
  async findCandidates(limit: number, scope?: { dropId: number; visible: DropVisibility }): Promise<DropCandidate[]> {
    if (scope && scope.visible.libraryIds.length === 0) return [];
    const from = alias(bookSeriesMemberships, 'dropped_at');
    const abandoned = alias(userBookStatus, 'abandoned');
    const later = alias(bookSeriesMemberships, 'later');
    const laterStatus = alias(userBookStatus, 'later_status');
    const filters: SQL[] = scope
      ? [
          eq(seriesDrops.id, scope.dropId),
          eq(books.status, 'present'),
          inArray(books.libraryId, scope.visible.libraryIds),
          ...(scope.visible.contentFilters ? buildContentFilterClauses(scope.visible.contentFilters, this.db) : []),
        ]
      : [];
    const rows = await this.db
      .select({
        dropId: seriesDrops.id,
        userId: seriesDrops.userId,
        bookId: books.id,
        previousStatus: sql<ReadStatus>`coalesce(${userBookStatus.status}, 'unread')`,
      })
      .from(seriesDrops)
      .innerJoin(
        abandoned,
        and(eq(abandoned.userId, seriesDrops.userId), eq(abandoned.bookId, seriesDrops.bookId), eq(abandoned.status, 'abandoned')),
      )
      .innerJoin(from, and(eq(from.bookId, seriesDrops.bookId), eq(from.seriesId, seriesDrops.seriesId)))
      .innerJoin(bookSeriesMemberships, and(eq(bookSeriesMemberships.seriesId, seriesDrops.seriesId), isAfter(bookSeriesMemberships, from)))
      .innerJoin(books, eq(books.id, bookSeriesMemberships.bookId))
      .leftJoin(userBookStatus, and(eq(userBookStatus.bookId, books.id), eq(userBookStatus.userId, seriesDrops.userId)))
      .leftJoin(seriesDropBooks, and(eq(seriesDropBooks.dropId, seriesDrops.id), eq(seriesDropBooks.bookId, books.id)))
      .where(
        and(
          isNull(seriesDropBooks.bookId),
          or(isNull(userBookStatus.status), inArray(userBookStatus.status, REPLACEABLE)),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(later)
              .innerJoin(laterStatus, and(eq(laterStatus.bookId, later.bookId), eq(laterStatus.userId, seriesDrops.userId)))
              .where(
                and(
                  eq(later.seriesId, seriesDrops.seriesId),
                  or(isAfter(later, from), samePosition(later, from)),
                  inArray(laterStatus.status, RESUMED),
                  gt(laterStatus.updatedAt, seriesDrops.createdAt),
                ),
              ),
          ),
          ...filters,
        ),
      )
      .orderBy(asc(seriesDrops.id), asc(books.id))
      .limit(limit);
    return rows;
  }

  /** Records what is about to be marked and returns only what no one else recorded meanwhile. */
  async claim(candidates: DropCandidate[]): Promise<DropCandidate[]> {
    if (candidates.length === 0) return [];
    const claimed = await this.db
      .insert(seriesDropBooks)
      .values(candidates.map(({ dropId, bookId, previousStatus }) => ({ dropId, bookId, previousStatus })))
      .onConflictDoNothing()
      .returning({ dropId: seriesDropBooks.dropId, bookId: seriesDropBooks.bookId });
    const keys = new Set(claimed.map((row) => `${row.dropId}:${row.bookId}`));
    return candidates.filter((row) => keys.has(`${row.dropId}:${row.bookId}`));
  }

  /** Forgets claims whose books were not marked after all, so the next look tries them again. */
  async release(userId: number, claimed: DropCandidate[]): Promise<void> {
    if (claimed.length === 0) return;
    await this.db.delete(seriesDropBooks).where(
      and(
        or(...claimed.map((row) => and(eq(seriesDropBooks.dropId, row.dropId), eq(seriesDropBooks.bookId, row.bookId)))),
        notExists(
          this.db
            .select({ one: sql`1` })
            .from(userBookStatus)
            .where(
              and(eq(userBookStatus.bookId, seriesDropBooks.bookId), eq(userBookStatus.userId, userId), eq(userBookStatus.status, 'not_interested')),
            ),
        ),
      ),
    );
  }

  /** Drops whose book is no longer Abandoned: a merge settled on another status, or an undo was cut short. */
  async findLeft(limit: number): Promise<Pick<SeriesDropRow, 'userId' | 'bookId'>[]> {
    return this.db
      .select({ userId: seriesDrops.userId, bookId: seriesDrops.bookId })
      .from(seriesDrops)
      .leftJoin(userBookStatus, and(eq(userBookStatus.bookId, seriesDrops.bookId), eq(userBookStatus.userId, seriesDrops.userId)))
      .where(or(isNull(userBookStatus.status), ne(userBookStatus.status, 'abandoned')))
      .orderBy(asc(seriesDrops.id))
      .limit(limit);
  }

  /**
   * Leaves the New Releases follow to another drop of the same series, whose undo then puts it back.
   * False when there is none.
   */
  async handOverFollow(drop: SeriesDropRow): Promise<boolean> {
    const [other] = await this.db
      .select()
      .from(seriesDrops)
      .where(and(eq(seriesDrops.userId, drop.userId), eq(seriesDrops.seriesId, drop.seriesId), ne(seriesDrops.id, drop.id)))
      .orderBy(asc(seriesDrops.id))
      .limit(1);
    if (!other) return false;
    await this.saveFollow(other.id, other.follow ?? drop.follow, other.wasUnfollowed && drop.wasUnfollowed);
    return true;
  }

  /** The next books the drop marked that still are Not Interested, with the status each had before. */
  async findMarked(
    drop: Pick<SeriesDropRow, 'id' | 'userId'>,
    afterBookId: number,
    limit: number,
  ): Promise<{ bookId: number; previousStatus: ReadStatus }[]> {
    return this.db
      .select({ bookId: seriesDropBooks.bookId, previousStatus: seriesDropBooks.previousStatus })
      .from(seriesDropBooks)
      .innerJoin(
        userBookStatus,
        and(eq(userBookStatus.bookId, seriesDropBooks.bookId), eq(userBookStatus.userId, drop.userId), eq(userBookStatus.status, 'not_interested')),
      )
      .where(and(eq(seriesDropBooks.dropId, drop.id), gt(seriesDropBooks.bookId, afterBookId)))
      .orderBy(asc(seriesDropBooks.bookId))
      .limit(limit);
  }

  async findSeriesName(seriesId: number): Promise<string | null> {
    const [row] = await this.db.select({ name: bookSeries.name }).from(bookSeries).where(eq(bookSeries.id, seriesId)).limit(1);
    return row?.name ?? null;
  }

  async remove(dropId: number): Promise<void> {
    await this.db.delete(seriesDrops).where(eq(seriesDrops.id, dropId));
  }
}

type Position = Record<'seriesIndex' | 'seriesUnit' | 'seriesVolumeIndex', SQLWrapper>;

/** Volumes are only followed by volumes and chapters by chapters, as in `findNextReadableBook`. */
function isAfter(book: Position, from: Position): SQL {
  const run = seriesVolumeSortKey(book.seriesVolumeIndex);
  const fromRun = seriesVolumeSortKey(from.seriesVolumeIndex);
  return sql`(${seriesUnitRank(book.seriesUnit)} = ${seriesUnitRank(from.seriesUnit)} AND (${run} > ${fromRun} OR (${run} = ${fromRun} AND ${seriesIndexSortKey(book.seriesIndex)} > ${seriesIndexSortKey(from.seriesIndex)})))`;
}

function samePosition(book: Position, from: Position): SQL {
  return sql`(${seriesUnitRank(book.seriesUnit)} = ${seriesUnitRank(from.seriesUnit)} AND ${seriesVolumeSortKey(book.seriesVolumeIndex)} = ${seriesVolumeSortKey(from.seriesVolumeIndex)} AND ${seriesIndexSortKey(book.seriesIndex)} = ${seriesIndexSortKey(from.seriesIndex)})`;
}
