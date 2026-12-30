import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, inArray, ne, notExists, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { Permission, type ContentFilterRules } from '@bookorbit/types';
import { bookExplicitFlags, books, userLibraryAccess, userPermissions, users, type BookExplicitFlagRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** Rows per insert, well under Postgres's bound parameter limit. */
const BATCH = 1000;

export interface ScannedBookFile {
  bookId: number;
  fileId: number;
}

/** A book file whose finished scan found no scenes, and when that scan started. */
export interface CleanBookFile extends ScannedBookFile {
  scannedAt: Date;
}

@Injectable()
export class ExplicitContentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(bookId: number): Promise<BookExplicitFlagRow | null> {
    const [row] = await this.db.select().from(bookExplicitFlags).where(eq(bookExplicitFlags.bookId, bookId)).limit(1);
    return row ?? null;
  }

  async setManual(bookId: number, explicit: boolean): Promise<BookExplicitFlagRow> {
    const [row] = await this.db
      .insert(bookExplicitFlags)
      .values({ bookId, explicit, source: 'manual', fileId: null })
      .onConflictDoUpdate({
        target: bookExplicitFlags.bookId,
        set: { explicit, source: 'manual', fileId: null, updatedAt: sql`now()` },
      })
      .returning();
    return row;
  }

  /**
   * Saves the same manual decision on many books, as if each was ticked by hand, all or nothing. A book
   * already holding that manual decision is left alone. Returns the books that changed.
   */
  async setManualMany(bookIds: readonly number[], explicit: boolean): Promise<number[]> {
    const unique = [...new Set(bookIds)];
    if (unique.length === 0) return [];
    return this.db.transaction(async (tx) => {
      const changed: number[] = [];
      for (let at = 0; at < unique.length; at += BATCH) {
        const rows = await tx
          .insert(bookExplicitFlags)
          .values(unique.slice(at, at + BATCH).map((bookId) => ({ bookId, explicit, source: 'manual' as const, fileId: null })))
          .onConflictDoUpdate({
            target: bookExplicitFlags.bookId,
            set: { explicit, source: 'manual', fileId: null, updatedAt: sql`now()` },
            setWhere: or(ne(bookExplicitFlags.explicit, explicit), ne(bookExplicitFlags.source, 'manual')),
          })
          .returning({ bookId: bookExplicitFlags.bookId });
        for (const row of rows) changed.push(row.bookId);
      }
      return changed;
    });
  }

  /** The listed books a person's content filters let them see. Null filters see every book. */
  async visibleIds(bookIds: readonly number[], contentFilters: ContentFilterRules | null): Promise<Set<number>> {
    const unique = [...new Set(bookIds)];
    if (contentFilters === null) return new Set(unique);
    const visible = new Set<number>();
    for (let at = 0; at < unique.length; at += BATCH) {
      const rows = await this.db
        .select({ id: books.id })
        .from(books)
        .where(and(inArray(books.id, unique.slice(at, at + BATCH)), ...buildContentFilterClauses(contentFilters, this.db)));
      for (const row of rows) visible.add(row.id);
    }
    return visible;
  }

  /**
   * Marks books the scan found scenes in. A book that already has a decision keeps it, unless an
   * earlier scan cleared it or it was only Romance.io's: scenes found in the text say more than a
   * spice level. Returns the books newly marked.
   */
  async markScanned(files: readonly ScannedBookFile[]): Promise<number[]> {
    if (files.length === 0) return [];
    const byBook = new Map<number, number>();
    for (const file of files) if (!byBook.has(file.bookId)) byBook.set(file.bookId, file.fileId);
    const values = [...byBook].map(([bookId, fileId]) => ({ bookId, explicit: true, source: 'scene_skip' as const, fileId }));
    const marked: number[] = [];
    for (let at = 0; at < values.length; at += BATCH) {
      const rows = await this.db
        .insert(bookExplicitFlags)
        .values(values.slice(at, at + BATCH))
        .onConflictDoUpdate({
          target: bookExplicitFlags.bookId,
          set: { explicit: true, source: 'scene_skip', fileId: sql`excluded.file_id`, updatedAt: sql`now()` },
          setWhere: or(
            and(eq(bookExplicitFlags.source, 'scene_skip'), eq(bookExplicitFlags.explicit, false)),
            eq(bookExplicitFlags.source, 'romance_io'),
          ),
        })
        .returning({ bookId: bookExplicitFlags.bookId });
      for (const row of rows) marked.push(row.bookId);
    }
    return marked;
  }

  /**
   * Clears the flag on books a scan found no scenes in, whoever set it, when it was set before that
   * scan started. A flag set later is a newer decision and stays. All or nothing. Returns the books cleared.
   */
  async clearScanned(files: readonly CleanBookFile[]): Promise<number[]> {
    if (files.length === 0) return [];
    const byBook = new Map<number, CleanBookFile>();
    for (const file of files) {
      const seen = byBook.get(file.bookId);
      if (!seen || file.scannedAt > seen.scannedAt) byBook.set(file.bookId, file);
    }
    const values = [...byBook.values()];
    return this.db.transaction(async (tx) => {
      const cleared: number[] = [];
      for (let at = 0; at < values.length; at += BATCH) {
        const rows = sql.join(
          values.slice(at, at + BATCH).map((file) => sql`(${file.bookId}::int, ${file.fileId}::int, ${file.scannedAt.toISOString()}::timestamptz)`),
          sql`, `,
        );
        const result = await tx.execute<{ book_id: number }>(sql`
          update ${bookExplicitFlags}
          set explicit = false, source = 'scene_skip', file_id = scanned.file_id, updated_at = now()
          from (values ${rows}) as scanned(book_id, file_id, scanned_at)
          where ${bookExplicitFlags.bookId} = scanned.book_id
            and ${bookExplicitFlags.explicit} = true
            and ${bookExplicitFlags.updatedAt} < scanned.scanned_at
          returning ${bookExplicitFlags.bookId} as book_id
        `);
        for (const row of result.rows) cleared.push(Number(row.book_id));
      }
      return cleared;
    });
  }

  /** The file whose scan marked the book, while the book still holds the scan's mark. */
  async flaggedFile(bookId: number): Promise<number | null> {
    const row = await this.find(bookId);
    return row?.explicit && row.source === 'scene_skip' ? row.fileId : null;
  }

  /** Book titles for the review notice. */
  async titles(bookIds: readonly number[]): Promise<Map<number, string | null>> {
    if (bookIds.length === 0) return new Map();
    const rows = await this.db
      .select({ bookId: schema.bookMetadata.bookId, title: schema.bookMetadata.title })
      .from(schema.bookMetadata)
      .where(inArray(schema.bookMetadata.bookId, [...bookIds]));
    return new Map(rows.map((row) => [row.bookId, row.title]));
  }

  /**
   * Who to ask about a newly marked book: active superusers, and people who manage metadata, can open the
   * book's library and are allowed explicit books.
   */
  async reviewers(bookId: number): Promise<number[]> {
    const hasPermission = (name: Permission) =>
      exists(
        this.db
          .select({ one: sql`1` })
          .from(userPermissions)
          .where(and(eq(userPermissions.userId, users.id), eq(userPermissions.permissionName, name))),
      );
    const canOpenLibrary = exists(
      this.db
        .select({ one: sql`1` })
        .from(userLibraryAccess)
        .innerJoin(books, eq(books.libraryId, userLibraryAccess.libraryId))
        .where(and(eq(userLibraryAccess.userId, users.id), eq(books.id, bookId))),
    );
    const blocked = this.db
      .select({ one: sql`1` })
      .from(userPermissions)
      .where(and(eq(userPermissions.userId, users.id), eq(userPermissions.permissionName, Permission.ExplicitContentBlocked)));
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.active, true),
          or(eq(users.isSuperuser, true), and(hasPermission(Permission.ManageMetadataConfig), canOpenLibrary, notExists(blocked))),
        ),
      );
    return rows.map((row) => row.id);
  }
}
