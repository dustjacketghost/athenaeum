import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookRequestDismissals, bookRequestSubscribers, bookRequests } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** A request that no longer wants the book, so its release day is nothing to look forward to. */
const CLOSED_STATUSES = ['rejected', 'cancelled'];

export type UpcomingRequestRow = Pick<
  typeof bookRequests.$inferSelect,
  'id' | 'companionRequestId' | 'mediaKind' | 'status' | 'title' | 'authors' | 'seriesName' | 'seriesIndex' | 'coverUrl'
>;

const UPCOMING_COLUMNS = {
  id: bookRequests.id,
  companionRequestId: bookRequests.companionRequestId,
  mediaKind: bookRequests.mediaKind,
  status: bookRequests.status,
  title: bookRequests.title,
  authors: bookRequests.authors,
  seriesName: bookRequests.seriesName,
  seriesIndex: bookRequests.seriesIndex,
  coverUrl: bookRequests.coverUrl,
};

/** Fork: the requests behind the dashboard's "Out Tuesday" widget. */
@Injectable()
export class UpcomingRequestsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Requests a user made or follows that come out on one day, as the "Mine" list has them: never
   * one they hid, nor one that was cancelled or rejected. Both halves of a pair can be returned,
   * so `limit` counts formats, and `total` counts books.
   */
  async findOutOn(userId: number, date: string, limit: number): Promise<{ rows: UpcomingRequestRow[]; total: number }> {
    const where = this.outOnWhere(userId, date);
    const [rows, totals] = await Promise.all([
      this.db
        .select(UPCOMING_COLUMNS)
        .from(bookRequests)
        .where(where)
        .orderBy(asc(sql`lower(${bookRequests.title})`), asc(bookRequests.id))
        .limit(limit),
      this.db
        .select({
          total: sql<number>`count(distinct least(${bookRequests.id}, coalesce(${bookRequests.companionRequestId}, ${bookRequests.id})))`.mapWith(
            Number,
          ),
        })
        .from(bookRequests)
        .where(where),
    ]);
    return { rows, total: totals[0]?.total ?? 0 };
  }

  /**
   * The given requests, where they would be listed by `findOutOn` too. A pair's halves can carry
   * different titles, so the limit there can keep one half and cut the other.
   */
  async findOutOnByIds(userId: number, date: string, ids: number[]): Promise<UpcomingRequestRow[]> {
    if (ids.length === 0) return [];
    return this.db
      .select(UPCOMING_COLUMNS)
      .from(bookRequests)
      .where(and(this.outOnWhere(userId, date), inArray(bookRequests.id, ids)));
  }

  private outOnWhere(userId: number, date: string): SQL {
    const subscribed = this.db
      .select({ id: bookRequestSubscribers.requestId })
      .from(bookRequestSubscribers)
      .where(eq(bookRequestSubscribers.userId, userId));
    const dismissed = this.db
      .select({ id: bookRequestDismissals.requestId })
      .from(bookRequestDismissals)
      .where(eq(bookRequestDismissals.userId, userId));
    return and(
      eq(bookRequests.publishedDate, date),
      or(eq(bookRequests.userId, userId), inArray(bookRequests.id, subscribed)),
      notInArray(bookRequests.id, dismissed),
      notInArray(bookRequests.status, CLOSED_STATUSES),
    ) as SQL;
  }
}
