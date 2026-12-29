import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, exists, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { StorygraphAccessRow, StorygraphPendingLinkRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

const access = schema.storygraphAccess;
const pending = schema.storygraphPendingLinks;
const settings = schema.storygraphUserSettings;

/** Fork: whether StoryGraph is answering each person, and the links waiting for it to. */
@Injectable()
export class StorygraphRetryRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Undefined when the person has no StoryGraph sign-in saved, so there is nothing to keep a record for. */
  async findAccess(userId: number): Promise<{ access: StorygraphAccessRow | null } | undefined> {
    const [row] = await this.db
      .select({ access })
      .from(settings)
      .leftJoin(access, eq(access.userId, settings.userId))
      .where(eq(settings.userId, userId))
      .limit(1);
    return row;
  }

  async saveAccess(userId: number, values: Partial<Omit<StorygraphAccessRow, 'userId'>>): Promise<void> {
    await this.db
      .insert(access)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: access.userId, set: values });
  }

  /** People whose next try is due, and anyone with a waiting link that has no next try and only needs one. */
  async findUserIdsDue(now: Date, limit: number): Promise<number[]> {
    const waiting = this.db
      .select({ one: sql`1` })
      .from(pending)
      .where(and(eq(pending.userId, settings.userId), eq(pending.status, 'waiting')));
    const rows = await this.db
      .select({ userId: settings.userId })
      .from(settings)
      .leftJoin(access, eq(access.userId, settings.userId))
      .where(
        or(
          lte(access.nextTryAt, now),
          and(isNull(access.nextTryAt), or(isNull(access.refusalReason), ne(access.refusalReason, 'signed_out')), exists(waiting)),
        ),
      )
      .orderBy(asc(access.nextTryAt), asc(settings.userId))
      .limit(limit);
    return rows.map((row) => row.userId);
  }

  async savePendingLink(userId: number, bookId: number, storygraphBookId: string): Promise<void> {
    const now = new Date();
    const values = { storygraphBookId, status: 'waiting' as const, savedAt: now, lastTriedAt: now };
    await this.db
      .insert(pending)
      .values({ userId, bookId, ...values })
      .onConflictDoUpdate({ target: [pending.userId, pending.bookId], set: values });
  }

  async findPendingLinks(userId: number, bookIds: number[]): Promise<StorygraphPendingLinkRow[]> {
    if (bookIds.length === 0) return [];
    return this.db
      .select()
      .from(pending)
      .where(and(eq(pending.userId, userId), inArray(pending.bookId, bookIds)));
  }

  /** The links tried longest ago first, so one StoryGraph never serves cannot hold up the others. */
  async findWaitingLinks(userId: number, limit: number): Promise<StorygraphPendingLinkRow[]> {
    return this.db
      .select()
      .from(pending)
      .where(and(eq(pending.userId, userId), eq(pending.status, 'waiting')))
      .orderBy(asc(pending.lastTriedAt), asc(pending.bookId))
      .limit(limit);
  }

  async countWaitingLinks(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(pending)
      .where(and(eq(pending.userId, userId), eq(pending.status, 'waiting')));
    return row?.value ?? 0;
  }

  async updatePendingLink(link: StorygraphPendingLinkRow, values: Partial<Pick<StorygraphPendingLinkRow, 'status' | 'lastTriedAt'>>): Promise<void> {
    await this.db.update(pending).set(values).where(this.sameLink(link));
  }

  async deletePendingLink(userId: number, bookId: number): Promise<void> {
    await this.db.delete(pending).where(and(eq(pending.userId, userId), eq(pending.bookId, bookId)));
  }

  /** Takes the link off the waiting list. False when it was cancelled or replaced in the meantime. */
  async claimPendingLink(link: StorygraphPendingLinkRow): Promise<boolean> {
    const rows = await this.db.delete(pending).where(this.sameLink(link)).returning({ bookId: pending.bookId });
    return rows.length > 0;
  }

  private sameLink(link: StorygraphPendingLinkRow) {
    return and(eq(pending.userId, link.userId), eq(pending.bookId, link.bookId), eq(pending.storygraphBookId, link.storygraphBookId));
  }
}
