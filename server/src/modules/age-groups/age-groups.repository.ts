import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { ContentFilterRules } from '@bookorbit/types';
import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { ageGroups, bookAgeGroups, books, userAgeGroupLimits, type AgeGroupRow, type UserAgeGroupLimitRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** Rows per statement, well under Postgres's bound parameter limit. */
const BATCH = 1000;

/** A book whose genres name exactly one age group, with the genre names that did. */
export interface GenreAgeGroupMatch {
  bookId: number;
  ageGroupIds: number[];
  genreNames: string[];
  currentAgeGroupId: number | null;
}

@Injectable()
export class AgeGroupsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(): Promise<AgeGroupRow[]> {
    return this.db.select().from(ageGroups).orderBy(asc(ageGroups.position), asc(ageGroups.id));
  }

  async find(id: number): Promise<AgeGroupRow | null> {
    const [row] = await this.db.select().from(ageGroups).where(eq(ageGroups.id, id)).limit(1);
    return row ?? null;
  }

  async findByName(name: string, exceptId?: number): Promise<AgeGroupRow | null> {
    const [row] = await this.db
      .select()
      .from(ageGroups)
      .where(and(sql`lower(${ageGroups.name}) = lower(${name})`, exceptId === undefined ? undefined : ne(ageGroups.id, exceptId)))
      .limit(1);
    return row ?? null;
  }

  async bookCounts(): Promise<Map<number, number>> {
    const rows = await this.db.select({ id: bookAgeGroups.ageGroupId, books: count() }).from(bookAgeGroups).groupBy(bookAgeGroups.ageGroupId);
    return new Map(rows.map((row) => [row.id, Number(row.books)]));
  }

  async total(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(ageGroups);
    return Number(row?.n ?? 0);
  }

  async isEmpty(): Promise<boolean> {
    return (await this.total()) === 0;
  }

  async insertMany(values: (typeof ageGroups.$inferInsert)[]): Promise<void> {
    if (values.length > 0) await this.db.insert(ageGroups).values(values).onConflictDoNothing();
  }

  async create(values: { name: string; ages: string | null; icon: string | null }): Promise<AgeGroupRow> {
    const [{ next }] = await this.db.select({ next: sql<number>`coalesce(max(${ageGroups.position}), -1) + 1` }).from(ageGroups);
    const [row] = await this.db
      .insert(ageGroups)
      .values({ ...values, position: Number(next) })
      .returning();
    return row;
  }

  async update(id: number, values: Partial<Pick<AgeGroupRow, 'name' | 'ages' | 'icon'>>): Promise<AgeGroupRow | null> {
    const [row] = await this.db.update(ageGroups).set(values).where(eq(ageGroups.id, id)).returning();
    return row ?? null;
  }

  async bookIdsWith(ageGroupId: number): Promise<number[]> {
    const rows = await this.db.select({ bookId: bookAgeGroups.bookId }).from(bookAgeGroups).where(eq(bookAgeGroups.ageGroupId, ageGroupId));
    return rows.map((row) => row.bookId);
  }

  async remove(id: number): Promise<boolean> {
    const rows = await this.db.delete(ageGroups).where(eq(ageGroups.id, id)).returning({ id: ageGroups.id });
    return rows.length > 0;
  }

  async reorder(ids: readonly number[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx.update(ageGroups).set({ position }).where(eq(ageGroups.id, id));
      }
    });
  }

  async findForBook(bookId: number): Promise<number | null> {
    const [row] = await this.db.select({ id: bookAgeGroups.ageGroupId }).from(bookAgeGroups).where(eq(bookAgeGroups.bookId, bookId)).limit(1);
    return row?.id ?? null;
  }

  /** Sets (or with null clears) the age group of every listed book, all or nothing. Returns the books that changed. */
  async setForBooks(bookIds: readonly number[], ageGroupId: number | null): Promise<number[]> {
    const unique = [...new Set(bookIds)];
    if (unique.length === 0) return [];
    return this.db.transaction(async (tx) => {
      const changed: number[] = [];
      for (let at = 0; at < unique.length; at += BATCH) {
        const slice = unique.slice(at, at + BATCH);
        const rows =
          ageGroupId === null
            ? await tx.delete(bookAgeGroups).where(inArray(bookAgeGroups.bookId, slice)).returning({ bookId: bookAgeGroups.bookId })
            : await tx
                .insert(bookAgeGroups)
                .values(slice.map((bookId) => ({ bookId, ageGroupId })))
                .onConflictDoUpdate({
                  target: bookAgeGroups.bookId,
                  set: { ageGroupId, updatedAt: sql`now()` },
                  setWhere: ne(bookAgeGroups.ageGroupId, ageGroupId),
                })
                .returning({ bookId: bookAgeGroups.bookId });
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

  /** Every book that has a genre named like an age group (any letter case), with the age groups those genres name. */
  /** Gives the age group only to listed books that have none, so a choice made meanwhile is kept. Returns the books that got it. */
  async assignIfUnset(bookIds: readonly number[], ageGroupId: number, executor?: Pick<Db, 'insert'>): Promise<number[]> {
    const unique = [...new Set(bookIds)];
    if (unique.length === 0) return [];
    const assign = async (tx: Pick<Db, 'insert'>) => {
      const assigned: number[] = [];
      for (let at = 0; at < unique.length; at += BATCH) {
        const rows = await tx
          .insert(bookAgeGroups)
          .values(unique.slice(at, at + BATCH).map((bookId) => ({ bookId, ageGroupId })))
          .onConflictDoNothing({ target: bookAgeGroups.bookId })
          .returning({ bookId: bookAgeGroups.bookId });
        for (const row of rows) assigned.push(row.bookId);
      }
      return assigned;
    };
    return executor ? assign(executor) : this.db.transaction(assign);
  }

  /** Each listed book's age group as it is now. Books without one are left out. */
  async currentFor(bookIds: readonly number[]): Promise<Map<number, number>> {
    const unique = [...new Set(bookIds)];
    const current = new Map<number, number>();
    for (let at = 0; at < unique.length; at += BATCH) {
      const rows = await this.db
        .select({ bookId: bookAgeGroups.bookId, ageGroupId: bookAgeGroups.ageGroupId })
        .from(bookAgeGroups)
        .where(inArray(bookAgeGroups.bookId, unique.slice(at, at + BATCH)));
      for (const row of rows) current.set(row.bookId, row.ageGroupId);
    }
    return current;
  }

  /** Lower-case names of genres that some person's genre restrictions include or exclude. */
  async restrictedGenreNames(): Promise<Set<string>> {
    const rows = await this.db
      .selectDistinct({ name: sql<string>`lower(${schema.genres.name})` })
      .from(schema.userContentFilterGenres)
      .innerJoin(schema.genres, eq(schema.userContentFilterGenres.genreId, schema.genres.id));
    return new Set(rows.map((row) => row.name));
  }

  /** How many people's age group limits hide this age group. */
  async limitsHiding(ageGroupId: number): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(userAgeGroupLimits)
      .where(sql`${ageGroupId} = any(${userAgeGroupLimits.hiddenAgeGroupIds})`);
    return Number(row?.total ?? 0);
  }

  async genreMatches(): Promise<GenreAgeGroupMatch[]> {
    const rows = await this.db.execute<{ book_id: number; age_group_ids: number[]; genre_names: string[]; current_id: number | null }>(sql`
      select bg.book_id,
             array_agg(distinct ag.id) as age_group_ids,
             array_agg(distinct g.name) as genre_names,
             bag.age_group_id as current_id
      from book_genres bg
      join genres g on g.id = bg.genre_id
      join age_groups ag on lower(ag.name) = lower(g.name)
      left join book_age_groups bag on bag.book_id = bg.book_id
      group by bg.book_id, bag.age_group_id
    `);
    return rows.rows.map((row) => ({
      bookId: Number(row.book_id),
      ageGroupIds: row.age_group_ids.map(Number),
      genreNames: row.genre_names,
      currentAgeGroupId: row.current_id === null ? null : Number(row.current_id),
    }));
  }

  async findLimit(userId: number): Promise<UserAgeGroupLimitRow | null> {
    const [row] = await this.db.select().from(userAgeGroupLimits).where(eq(userAgeGroupLimits.userId, userId)).limit(1);
    return row ?? null;
  }

  async saveLimit(userId: number, hiddenAgeGroupIds: number[], hideUnassigned: boolean): Promise<UserAgeGroupLimitRow | null> {
    if (hiddenAgeGroupIds.length === 0 && !hideUnassigned) {
      await this.db.delete(userAgeGroupLimits).where(eq(userAgeGroupLimits.userId, userId));
      return null;
    }
    const [row] = await this.db
      .insert(userAgeGroupLimits)
      .values({ userId, hiddenAgeGroupIds, hideUnassigned })
      .onConflictDoUpdate({ target: userAgeGroupLimits.userId, set: { hiddenAgeGroupIds, hideUnassigned, updatedAt: sql`now()` } })
      .returning();
    return row;
  }

  async findUser(userId: number): Promise<{ id: number; isSuperuser: boolean } | null> {
    const [row] = await this.db
      .select({ id: schema.users.id, isSuperuser: schema.users.isSuperuser })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    return row ?? null;
  }
}
