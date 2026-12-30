import { Inject, Injectable } from '@nestjs/common';
import { DISCOVER_REQUESTED_DAYS, type DiscoveryHideReason } from '@bookorbit/types';
import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookRequests, discoverRequests, discoveryDismissals, releaseUserStates, upcomingReleases } from '../../db/schema';
import type { StoredDiscoveryWork } from '../../db/schema';
import { OLD_NEW_RELEASE_REQUEST_NOTE } from '../new-releases/release-request';

/** Far more requests than anybody files in the days listed; only guards the query. */
const REQUESTED_LIMIT = 1_000;

export interface HiddenSources {
  works: boolean;
  releases: boolean;
}

export interface HiddenRow {
  kind: 'work' | 'release';
  ref: string;
  reason: DiscoveryHideReason;
  hiddenAt: Date;
  work: StoredDiscoveryWork | null;
  release: { title: string; authors: string[]; seriesName: string | null; seriesIndex: number | null; coverUrl: string | null } | null;
}

@Injectable()
export class DiscoverHubRepository {
  constructor(@Inject(DB) private readonly db: NodePgDatabase<typeof schema>) {}

  /** Requests made from Discover in the days it lists, newest first, without the cancelled ones. */
  requested(userId: number) {
    const requestedAt = sql<Date>`coalesce(${discoverRequests.createdAt}, ${bookRequests.createdAt})`.mapWith(bookRequests.createdAt);
    return this.db
      .select({
        id: bookRequests.id,
        userId: bookRequests.userId,
        fulfillerUserId: bookRequests.fulfillerUserId,
        mediaKind: bookRequests.mediaKind,
        status: bookRequests.status,
        title: bookRequests.title,
        authors: bookRequests.authors,
        seriesName: bookRequests.seriesName,
        seriesIndex: bookRequests.seriesIndex,
        coverUrl: bookRequests.coverUrl,
        companionRequestId: bookRequests.companionRequestId,
        requestedAt,
      })
      .from(bookRequests)
      .leftJoin(discoverRequests, and(eq(discoverRequests.requestId, bookRequests.id), eq(discoverRequests.userId, userId)))
      .where(
        and(
          ne(bookRequests.status, 'cancelled'),
          gte(requestedAt, sql`now() - make_interval(days => ${DISCOVER_REQUESTED_DAYS})`),
          or(
            isNotNull(discoverRequests.requestId),
            // Made on the old New Releases page, before Discover kept a list.
            and(eq(bookRequests.userId, userId), eq(bookRequests.note, OLD_NEW_RELEASE_REQUEST_NOTE)),
          ),
        ),
      )
      .orderBy(desc(requestedAt), desc(bookRequests.id))
      .limit(REQUESTED_LIMIT);
  }

  async forgetRequests(userId: number, requestIds: number[]): Promise<void> {
    if (requestIds.length === 0) return;
    await this.db.delete(discoverRequests).where(and(eq(discoverRequests.userId, userId), inArray(discoverRequests.requestId, requestIds)));
  }

  /** A page of what the user hid on either shelf, newest first, and how many there are in all. */
  async hidden(userId: number, sources: HiddenSources, offset: number, limit: number): Promise<{ rows: HiddenRow[]; total: number }> {
    const works = sql`
      SELECT 'work' AS kind, d.work_hash AS ref, d.reason, d.created_at AS hidden_at FROM ${discoveryDismissals} d
      WHERE d.user_id = ${userId} AND d.work IS NOT NULL`;
    const releases = sql`
      SELECT 'release' AS kind, s.release_id::text AS ref, 'hidden' AS reason, s.updated_at AS hidden_at FROM ${releaseUserStates} s
      WHERE s.user_id = ${userId} AND s.state = 'dismissed'`;
    const chosen = [...(sources.works ? [works] : []), ...(sources.releases ? [releases] : [])];
    if (chosen.length === 0) return { rows: [], total: 0 };
    const all = sql.join(chosen, sql` UNION ALL `);
    const [page, count] = await Promise.all([
      this.db.execute<{ kind: 'work' | 'release'; ref: string; reason: DiscoveryHideReason; hidden_at: Date | string }>(
        sql`SELECT * FROM (${all}) hidden ORDER BY hidden_at DESC, kind, ref OFFSET ${offset} LIMIT ${limit}`,
      ),
      this.db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM (${all}) hidden`),
    ]);
    const refs = (kind: HiddenRow['kind']) => page.rows.filter((row) => row.kind === kind).map((row) => row.ref);
    const [workRows, releaseRows] = await Promise.all([this.works(userId, refs('work')), this.releases(refs('release').map(Number))]);
    return {
      total: count.rows[0]?.total ?? 0,
      rows: page.rows.map((row) => ({
        kind: row.kind,
        ref: row.ref,
        reason: row.reason,
        hiddenAt: new Date(row.hidden_at),
        work: row.kind === 'work' ? (workRows.get(row.ref) ?? null) : null,
        release: row.kind === 'release' ? (releaseRows.get(Number(row.ref)) ?? null) : null,
      })),
    };
  }

  private async works(userId: number, hashes: string[]) {
    if (hashes.length === 0) return new Map<string, StoredDiscoveryWork>();
    const rows = await this.db
      .select({ hash: discoveryDismissals.workHash, work: discoveryDismissals.work })
      .from(discoveryDismissals)
      .where(and(eq(discoveryDismissals.userId, userId), inArray(discoveryDismissals.workHash, hashes)));
    return new Map(rows.flatMap((row) => (row.work ? [[row.hash, row.work] as const] : [])));
  }

  private async releases(ids: number[]) {
    if (ids.length === 0) return new Map<number, NonNullable<HiddenRow['release']>>();
    const rows = await this.db
      .select({
        id: upcomingReleases.id,
        title: upcomingReleases.title,
        authors: upcomingReleases.authors,
        seriesName: upcomingReleases.seriesName,
        seriesIndex: upcomingReleases.seriesIndex,
        coverUrl: upcomingReleases.coverUrl,
      })
      .from(upcomingReleases)
      .where(inArray(upcomingReleases.id, ids));
    return new Map(rows.map(({ id, ...release }) => [id, release] as const));
  }

  /**
   * Shows everything again that the reader's shelves hid. With Coming soon alone, that is the books
   * hidden there (`releaseHashes`) and marks without a work, which no list can show.
   */
  async clearHidden(userId: number, sources: HiddenSources, releaseHashes: string[]): Promise<void> {
    if (!sources.works && !sources.releases) return;
    const marks = sources.works ? undefined : or(isNull(discoveryDismissals.work), inArray(discoveryDismissals.workHash, releaseHashes));
    await this.db.transaction(async (tx) => {
      await tx.delete(discoveryDismissals).where(and(eq(discoveryDismissals.userId, userId), marks));
      if (sources.releases) {
        await tx.delete(releaseUserStates).where(and(eq(releaseUserStates.userId, userId), eq(releaseUserStates.state, 'dismissed')));
      }
    });
  }
}
