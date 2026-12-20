import { Inject, Injectable, Optional } from '@nestjs/common';
import { isComicFormat, isMagazinesRegexMetadata, type SeriesKind, type SeriesUnit, seriesUnitClass } from '@bookorbit/types';
import { and, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookFiles, bookMetadata, bookSeries, bookSeriesMemberships, bookSeriesPending, books, libraries } from '../../db/schema';
import { refreshSeriesSortNames } from '../../db/book-sort-title';
import { carryMagazineNaming } from '../../db/magazine-naming-sql';
import { syncIssueOrderDates } from '../../db/series-order-date-sql';
import { issueNumberEndBeside } from '../utils/published-date-precision.utils';
import { SeriesExpectedCountService } from './series-expected-count.service';
import { SeriesIdentityService } from './series-identity.service';

type Db = NodePgDatabase<typeof schema>;
type DbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0];
type SeriesMembershipExecutor = Pick<Db, 'delete' | 'execute' | 'insert' | 'select' | 'update'> | DbTransaction;
type SeriesResolveExecutor = Pick<Db, 'insert' | 'select'> | DbTransaction;
type SeriesMembershipReadExecutor = Pick<Db, 'select'> | DbTransaction;

export type SeriesMembershipInput = {
  seriesName: string | null;
  seriesIndex?: string | null;
  /** The end of a double issue's number, kept for the primary magazine. Omitted keeps the stored one while its number stays. */
  seriesIndexEnd?: string | null;
  /** Omitted keeps the unit this book already has in that series; null clears it. */
  unit?: SeriesUnit | null;
  /** Omitted keeps the stored one. Only a chapter or issue keeps a volume index. */
  volumeIndex?: string | null;
  /** Fork: the exact series a person picked; ignored when it no longer carries this name. */
  seriesId?: number | null;
  /** Fork: start a new series of this name beside any that already have it. */
  newSeries?: boolean;
  /** Omitted keeps a book in the kind of series it is in: see `resolveKind`. */
  kind?: SeriesKind;
};

/** Fork: a series the book names that could not be told apart from another of the same name. */
export type SeriesPendingRef = {
  seriesName: string;
  seriesIndex: string | null;
  unit: SeriesUnit | null;
  volumeIndex: string | null;
  /** Position among everything the book named; 0 is its main series. */
  displayOrder: number;
};

export type SeriesMembershipRef = {
  seriesId: number;
  seriesName: string;
  seriesIndex: string | null;
  /** Only while it is being written. */
  seriesIndexEnd?: string | null;
  unit: SeriesUnit | null;
  volumeIndex: string | null;
  displayOrder: number;
  expectedBookCount: number | null;
  kind: SeriesKind;
};

export type SeriesMembershipOptions = {
  /** A person named the series: a name only a magazine has means that magazine, for a book that can be one of its issues. */
  joinMagazines?: boolean;
};

function numberEndOf({ seriesIndex, seriesIndexEnd }: SeriesMembershipRef) {
  if (seriesIndexEnd === undefined) return issueNumberEndBeside(seriesIndex);
  return seriesIndex !== null && seriesIndexEnd !== null && Number(seriesIndexEnd) > Number(seriesIndex) ? seriesIndexEnd : null;
}

type CurrentUnit = { unit: SeriesUnit | null; volumeIndex: string | null };
type CurrentUnits = { bySeries: Map<number, CurrentUnit>; primary: CurrentUnit | undefined };
type PendingMembership = SeriesPendingRef;

@Injectable()
export class SeriesMembershipService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly seriesIdentity: SeriesIdentityService,
    @Optional() private readonly seriesExpectedCount?: SeriesExpectedCountService,
  ) {}

  async replaceForBook(
    bookId: number,
    memberships: readonly SeriesMembershipInput[] | null | undefined,
    executor: SeriesMembershipExecutor = this.db,
    options: SeriesMembershipOptions = {},
  ): Promise<SeriesMembershipRef[]> {
    const current = await this.findByBookId(bookId, executor);
    const currentPending = await this.findPendingByBookId(bookId, executor);
    const { resolved, pending } = await this.resolveMemberships(bookId, memberships ?? [], current, currentPending, executor, options);

    const removed = await executor
      .delete(bookSeriesMemberships)
      .where(eq(bookSeriesMemberships.bookId, bookId))
      .returning({ seriesId: bookSeriesMemberships.seriesId });
    await executor.delete(bookSeriesPending).where(eq(bookSeriesPending.bookId, bookId));

    if (resolved.length > 0) {
      await executor.insert(bookSeriesMemberships).values(
        resolved.map((membership) => ({
          bookId,
          seriesId: membership.seriesId,
          seriesIndex: membership.seriesIndex,
          seriesUnit: membership.unit,
          seriesVolumeIndex: membership.volumeIndex,
          displayOrder: membership.displayOrder,
        })),
      );
    }
    if (pending.length > 0) {
      await executor.insert(bookSeriesPending).values(
        pending.map((entry) => ({
          bookId,
          seriesName: entry.seriesName,
          seriesIndex: entry.seriesIndex,
          seriesUnit: entry.unit,
          seriesVolumeIndex: entry.volumeIndex,
          displayOrder: entry.displayOrder,
        })),
      );
    }

    await this.syncPrimaryMetadata(bookId, resolved, executor, pending);
    await this.refreshSortNamesOfChangedSeries(
      removed.map((row) => row.seriesId),
      resolved.map((membership) => membership.seriesId),
      executor,
    );
    const primary = pending.some((entry) => entry.displayOrder === 0) ? undefined : resolved[0];
    const currentPrimary = current.find((membership) => membership.displayOrder === 0);
    if (primary?.kind === 'periodical' && currentPrimary?.kind === 'periodical' && currentPrimary.seriesId !== primary.seriesId) {
      await this.carryNamingOfEmptiedMagazine(currentPrimary.seriesId, primary.seriesId, executor);
    }
    if (resolved.some((membership) => membership.kind === 'periodical')) await syncIssueOrderDates(executor, [bookId]);
    // Fork: the series the book left too, so a total raised for this book's old number can settle.
    await this.seriesExpectedCount?.followLibraryNumbers(
      [...current, ...resolved].map((membership) => membership.seriesId),
      executor,
    );
    return resolved;
  }

  /** A series gains or loses a member language when a book joins or leaves it, so its automatic Sort Name is rebuilt. */
  private async refreshSortNamesOfChangedSeries(
    before: readonly number[],
    after: readonly number[],
    executor: SeriesMembershipExecutor,
  ): Promise<void> {
    const kept = new Set(before.filter((id) => after.includes(id)));
    const changed = [...new Set([...before, ...after])].filter((id) => !kept.has(id));
    if (changed.length > 0) await refreshSeriesSortNames(executor, changed);
  }

  /** Call after writing a published date without touching the series: a magazine issue sits at its date. */
  async syncOrderDates(bookIds: readonly number[], executor: Pick<Db, 'execute'> = this.db): Promise<void> {
    await syncIssueOrderDates(executor, bookIds);
  }

  /** `primaryKind` is the kind the source of the series name established; without it the book keeps the kind it has. */
  async syncPrimaryFromMetadata(
    bookId: number,
    executor: SeriesMembershipExecutor = this.db,
    primaryKind?: SeriesKind,
  ): Promise<SeriesMembershipRef[]> {
    const [metadata] = await executor
      .select({
        seriesId: bookMetadata.seriesId,
        seriesName: bookMetadata.seriesName,
        seriesIndex: bookMetadata.seriesIndex,
        seriesUnit: bookMetadata.seriesUnit,
        seriesVolumeIndex: bookMetadata.seriesVolumeIndex,
      })
      .from(bookMetadata)
      .where(eq(bookMetadata.bookId, bookId))
      .limit(1);

    const current = await this.findByBookId(bookId, executor);
    const pendingNow = await this.findPendingByBookId(bookId, executor);
    // Fork: the other series keep their exact ids, and those still waiting for a pick stay waiting.
    const ordered: Array<{ order: number; input: SeriesMembershipInput }> = [
      ...current
        .filter((membership) => membership.displayOrder !== 0)
        .map((membership) => ({
          order: membership.displayOrder,
          input: {
            seriesId: membership.seriesId,
            seriesName: membership.seriesName,
            seriesIndex: membership.seriesIndex,
            unit: membership.unit,
            volumeIndex: membership.volumeIndex,
            kind: membership.kind,
          },
        })),
      ...pendingNow
        .filter((entry) => entry.displayOrder !== 0)
        .map((entry) => ({ order: entry.displayOrder, input: { seriesName: entry.seriesName, seriesIndex: entry.seriesIndex } })),
    ];
    const rest = ordered.sort((a, b) => a.order - b.order).map((entry) => entry.input);
    const displayName = this.seriesIdentity.normalizeDisplayName(metadata?.seriesName);

    if (!displayName) return this.replaceForBook(bookId, rest, executor);

    return this.replaceForBook(
      bookId,
      [
        {
          seriesId: metadata?.seriesId ?? null,
          seriesName: displayName,
          seriesIndex: metadata?.seriesIndex ?? null,
          unit: metadata?.seriesUnit ?? null,
          volumeIndex: metadata?.seriesVolumeIndex ?? null,
          kind: primaryKind ?? this.keptKind(displayName, current),
        },
        ...rest,
      ],
      executor,
    );
  }

  async syncPrimaryFromMetadataForBooks(bookIds: number[], executor: SeriesMembershipExecutor = this.db): Promise<void> {
    for (const bookId of bookIds) {
      await this.syncPrimaryFromMetadata(bookId, executor);
    }
  }

  async findByBookId(bookId: number, executor: SeriesMembershipReadExecutor = this.db): Promise<SeriesMembershipRef[]> {
    const map = await this.findByBookIds([bookId], executor);
    return map.get(bookId) ?? [];
  }

  async findByBookIds(bookIds: number[], executor: SeriesMembershipReadExecutor = this.db): Promise<Map<number, SeriesMembershipRef[]>> {
    const result = new Map<number, SeriesMembershipRef[]>();
    if (bookIds.length === 0) return result;

    const rows = await executor
      .select({
        bookId: bookSeriesMemberships.bookId,
        seriesId: bookSeriesMemberships.seriesId,
        seriesName: bookSeries.name,
        seriesIndex: bookSeriesMemberships.seriesIndex,
        unit: bookSeriesMemberships.seriesUnit,
        volumeIndex: bookSeriesMemberships.seriesVolumeIndex,
        displayOrder: bookSeriesMemberships.displayOrder,
        expectedBookCount: bookSeries.expectedBookCount,
        kind: bookSeries.kind,
      })
      .from(bookSeriesMemberships)
      .innerJoin(bookSeries, eq(bookSeries.id, bookSeriesMemberships.seriesId))
      .where(inArray(bookSeriesMemberships.bookId, bookIds))
      .orderBy(asc(bookSeriesMemberships.bookId), asc(bookSeriesMemberships.displayOrder), asc(bookSeriesMemberships.seriesId));

    for (const row of rows) {
      const list = result.get(row.bookId) ?? [];
      list.push({
        seriesId: row.seriesId,
        seriesName: row.seriesName,
        seriesIndex: row.seriesIndex,
        unit: row.unit ?? null,
        volumeIndex: row.volumeIndex ?? null,
        displayOrder: row.displayOrder,
        expectedBookCount: row.expectedBookCount ?? null,
        kind: row.kind,
      });
      result.set(row.bookId, list);
    }

    return result;
  }

  /** Fork: the series each book names but that still need a person to pick which one. */
  async findPendingByBookIds(bookIds: number[], executor: SeriesMembershipReadExecutor = this.db): Promise<Map<number, SeriesPendingRef[]>> {
    const result = new Map<number, SeriesPendingRef[]>();
    if (bookIds.length === 0) return result;
    const rows = await executor
      .select({
        bookId: bookSeriesPending.bookId,
        seriesName: bookSeriesPending.seriesName,
        seriesIndex: bookSeriesPending.seriesIndex,
        unit: bookSeriesPending.seriesUnit,
        volumeIndex: bookSeriesPending.seriesVolumeIndex,
        displayOrder: bookSeriesPending.displayOrder,
      })
      .from(bookSeriesPending)
      .where(inArray(bookSeriesPending.bookId, bookIds))
      .orderBy(asc(bookSeriesPending.bookId), asc(bookSeriesPending.displayOrder));
    for (const { bookId, ...entry } of rows) {
      const list = result.get(bookId) ?? [];
      list.push(entry);
      result.set(bookId, list);
    }
    return result;
  }

  async findPendingByBookId(bookId: number, executor: SeriesMembershipReadExecutor = this.db): Promise<SeriesPendingRef[]> {
    return (await this.findPendingByBookIds([bookId], executor)).get(bookId) ?? [];
  }

  async backfillFromMetadata(executor: Pick<Db, 'execute'> = this.db): Promise<void> {
    await executor.execute(sql`
      INSERT INTO ${bookSeriesMemberships} (book_id, series_id, series_index, series_unit, series_volume_index, display_order)
      SELECT ${bookMetadata.bookId}, ${bookMetadata.seriesId}, ${bookMetadata.seriesIndex}, ${bookMetadata.seriesUnit}, ${bookMetadata.seriesVolumeIndex}, 0
      FROM ${bookMetadata}
      WHERE ${bookMetadata.seriesId} IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM ${bookSeriesMemberships}
          WHERE ${bookSeriesMemberships.bookId} = ${bookMetadata.bookId}
        )
      ON CONFLICT DO NOTHING
    `);
  }

  async syncPrimaryMetadata(
    bookId: number,
    memberships: readonly SeriesMembershipRef[],
    executor: SeriesMembershipExecutor = this.db,
    pending: readonly PendingMembership[] = [],
  ): Promise<void> {
    // Fork: a main series still waiting for a pick keeps its name and number but no series id.
    const pendingPrimary = pending.find((entry) => entry.displayOrder === 0) ?? null;
    const primary = pendingPrimary ? null : (memberships[0] ?? null);
    await executor
      .update(bookMetadata)
      .set({
        seriesId: primary?.seriesId ?? null,
        seriesName: primary?.seriesName ?? pendingPrimary?.seriesName ?? null,
        seriesIndex: primary?.seriesIndex ?? pendingPrimary?.seriesIndex ?? null,
        seriesUnit: primary?.unit ?? pendingPrimary?.unit ?? null,
        seriesVolumeIndex: primary?.volumeIndex ?? pendingPrimary?.volumeIndex ?? null,
        issueNumberEnd: primary?.kind === 'periodical' ? numberEndOf(primary) : null,
        // Set by the sync that follows for a magazine issue, and empty for every other book.
        ...(primary?.kind === 'periodical' ? {} : { seriesOrderDate: null }),
        updatedAt: new Date(),
      })
      .where(eq(bookMetadata.bookId, bookId));
    await executor.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
  }

  /**
   * The kind a name means for a book that says none: the one the book is already in under that name,
   * else its primary's, because naming the primary anew renames the magazine the issue is in.
   */
  private keptKind(displayName: string, current: readonly SeriesMembershipRef[]): SeriesKind {
    const key = this.seriesIdentity.normalizeName(displayName);
    const held = current.find((membership) => this.seriesIdentity.normalizeName(membership.seriesName) === key);
    return (held ?? current.find((membership) => membership.displayOrder === 0))?.kind ?? 'books';
  }

  private async resolveKind(
    bookId: number,
    membership: SeriesMembershipInput,
    normalizedName: string,
    isPrimary: boolean,
    current: readonly SeriesMembershipRef[],
    executor: SeriesMembershipReadExecutor,
    options: SeriesMembershipOptions,
  ): Promise<SeriesKind> {
    if (membership.kind) return membership.kind;
    const held = current.find((row) => this.seriesIdentity.normalizeName(row.seriesName) === normalizedName);
    if (held) return held.kind;
    const primary = current.find((row) => row.displayOrder === 0);
    if (isPrimary && primary?.kind === 'periodical') return 'periodical';
    if (!options.joinMagazines) return 'books';
    const rows = await executor
      .select({ kind: bookSeries.kind })
      .from(bookSeries)
      .where(
        and(
          eq(bookSeries.normalizedName, normalizedName),
          exists(
            executor
              .select({ one: sql`1` })
              .from(bookSeriesMemberships)
              .where(eq(bookSeriesMemberships.seriesId, bookSeries.id)),
          ),
        ),
      );
    if (rows.length !== 1 || rows[0]!.kind === 'books') return 'books';
    return (await this.canBeIssue(bookId, executor)) ? 'periodical' : 'books';
  }

  /** Novels share names with magazines ("Dragon"), so outside a library of magazines only a file with fixed pages joins one by name. */
  private async canBeIssue(bookId: number, executor: SeriesMembershipReadExecutor): Promise<boolean> {
    const [book] = await executor
      .select({ rules: libraries.regexMetadata, format: bookFiles.format })
      .from(books)
      .innerJoin(libraries, eq(libraries.id, books.libraryId))
      .leftJoin(bookFiles, eq(bookFiles.id, books.primaryFileId))
      .where(eq(books.id, bookId))
      .limit(1);
    return !!book && (isMagazinesRegexMetadata(book.rules) || ['pdf', 'djvu'].includes(book.format ?? '') || isComicFormat(book.format ?? ''));
  }

  /** Issues that moved one by one until none was left were a rename, and the new name takes the old one's file naming. */
  private async carryNamingOfEmptiedMagazine(fromSeriesId: number, toSeriesId: number, executor: Pick<Db, 'select' | 'update'>): Promise<void> {
    const [left] = await executor
      .select({ bookId: bookSeriesMemberships.bookId })
      .from(bookSeriesMemberships)
      .where(eq(bookSeriesMemberships.seriesId, fromSeriesId))
      .limit(1);
    if (!left) await carryMagazineNaming(executor, [fromSeriesId], toSeriesId);
  }

  /**
   * Fork. Each named series becomes an exact series (a picked id, a new series, or one name match),
   * or waits for a person when it matches several series that share the name.
   */
  private async resolveMemberships(
    bookId: number,
    memberships: readonly SeriesMembershipInput[],
    current: readonly SeriesMembershipRef[],
    currentPending: readonly SeriesPendingRef[],
    executor: SeriesResolveExecutor,
    options: SeriesMembershipOptions,
  ): Promise<{ resolved: SeriesMembershipRef[]; pending: PendingMembership[] }> {
    const units = this.currentUnits(current);
    const waitingUnits = new Map(
      currentPending.map((entry) => [this.seriesIdentity.normalizeName(entry.seriesName), { unit: entry.unit, volumeIndex: entry.volumeIndex }]),
    );
    const resolved: SeriesMembershipRef[] = [];
    const pending: PendingMembership[] = [];
    const seenIds = new Set<number>();
    const seenPending = new Set<string>();
    const currentSeriesIds = new Set(current.map((membership) => membership.seriesId));
    let position = 0;

    for (const membership of memberships) {
      const displayName = this.seriesIdentity.normalizeDisplayName(membership.seriesName);
      const normalizedName = this.seriesIdentity.normalizeName(displayName);
      if (!displayName || !normalizedName) continue;
      const seriesIndex = membership.seriesIndex ?? null;

      const picked = await this.findPickedSeries(membership, normalizedName, executor);
      const kind = picked?.kind ?? (await this.resolveKind(bookId, membership, normalizedName, position === 0, current, executor, options));
      const seriesId = picked ? picked.id : await this.pickSeriesId(bookId, membership, displayName, currentSeriesIds, kind, executor);
      const asFiled = kind === 'periodical' ? { ...membership, unit: 'issue' as const } : membership;
      if (seriesId === 'pending') {
        if (seenPending.has(normalizedName)) continue;
        seenPending.add(normalizedName);
        const pendingUnits = this.pickUnits(asFiled, waitingUnits.get(normalizedName) ?? (position === 0 ? units.primary : undefined));
        pending.push({ seriesName: displayName, seriesIndex, displayOrder: position, ...pendingUnits });
        position += 1;
        continue;
      }
      if (seriesId == null || seenIds.has(seriesId)) continue;

      seenIds.add(seriesId);
      // The unit describes the book's file, so a renamed primary series keeps the primary's unit.
      const kept = units.bySeries.get(seriesId) ?? waitingUnits.get(normalizedName) ?? (position === 0 ? units.primary : undefined);
      resolved.push({
        seriesId,
        seriesName: displayName,
        seriesIndex,
        ...(membership.seriesIndexEnd !== undefined ? { seriesIndexEnd: membership.seriesIndexEnd } : {}),
        ...this.pickUnits(asFiled, kept),
        displayOrder: resolved.length,
        expectedBookCount: null,
        kind,
      });
      position += 1;
    }

    return { resolved, pending };
  }

  private currentUnits(current: readonly SeriesMembershipRef[]): CurrentUnits {
    const units = (ref: SeriesMembershipRef): CurrentUnit => ({ unit: ref.unit, volumeIndex: ref.volumeIndex });
    const primary = current.find((ref) => ref.displayOrder === 0);
    return { bySeries: new Map(current.map((ref) => [ref.seriesId, units(ref)])), primary: primary ? units(primary) : undefined };
  }

  private pickUnits(membership: SeriesMembershipInput, kept: CurrentUnit | undefined): CurrentUnit {
    const unit = membership.unit !== undefined ? membership.unit : (kept?.unit ?? null);
    const volumeIndex = membership.volumeIndex !== undefined ? membership.volumeIndex : (kept?.volumeIndex ?? null);
    return { unit, volumeIndex: seriesUnitClass(unit) === 'chapter' ? volumeIndex : null };
  }

  /** Fork: the exact series a person picked, while it still carries this name (and the kind asked for, if any). */
  private async findPickedSeries(
    membership: SeriesMembershipInput,
    normalizedName: string,
    executor: SeriesMembershipReadExecutor,
  ): Promise<{ id: number; kind: SeriesKind } | null> {
    if (membership.seriesId == null) return null;
    const [row] = await executor
      .select({ id: bookSeries.id, kind: bookSeries.kind })
      .from(bookSeries)
      .where(
        and(
          eq(bookSeries.id, membership.seriesId),
          eq(bookSeries.normalizedName, normalizedName),
          membership.kind ? eq(bookSeries.kind, membership.kind) : undefined,
        ),
      )
      .limit(1);
    return row ?? null;
  }

  private async pickSeriesId(
    bookId: number,
    membership: SeriesMembershipInput,
    displayName: string,
    currentSeriesIds: ReadonlySet<number>,
    kind: SeriesKind,
    executor: SeriesResolveExecutor,
  ): Promise<number | 'pending' | null> {
    if (membership.newSeries) return this.seriesIdentity.createSeriesVariant(displayName, executor, kind);

    const match = await this.seriesIdentity.resolveForBook(displayName, { bookId, currentSeriesIds }, executor, kind);
    if (!match) return null;
    return match.kind === 'series' ? match.seriesId : 'pending';
  }
}
