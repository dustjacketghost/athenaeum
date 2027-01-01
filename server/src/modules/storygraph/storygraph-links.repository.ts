import { Inject, Injectable } from '@nestjs/common';
import { STORYGRAPH_GUESS_METHOD, type StorygraphLinkView } from '@bookorbit/types';
import { and, asc, eq, exists, inArray, isNotNull, isNull, not, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { accentInsensitiveIlike, buildSearchPattern } from '../../common/utils/accent-insensitive-search.utils';
import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { StorygraphBookAccessScope } from './storygraph.repository';

type Db = NodePgDatabase<typeof schema>;

export interface StorygraphLinkRow {
  bookId: number;
  title: string | null;
  authorName: string | null;
  storygraphBookId: string | null;
  matchMethod: string | null;
  matchError: string | null;
}

const state = schema.storygraphBookState;
const pending = schema.storygraphPendingLinks;

/** No match, a match that went wrong, or a link StoryGraph has not confirmed. */
const PROBLEM = or(isNotNull(state.matchError), isNull(state.storygraphBookId), isNotNull(pending.bookId))!;
const GUESS = sql`coalesce(${state.matchMethod} = ${STORYGRAPH_GUESS_METHOD}, false)`;
const NEEDS_REVIEW = or(PROBLEM, GUESS)!;

/** Fork: one person's StoryGraph links across every book they can reach. */
@Injectable()
export class StorygraphLinksRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async count(userId: number, scope: StorygraphBookAccessScope, search: string | undefined): Promise<Record<StorygraphLinkView, number>> {
    const where = this.where(scope, search);
    if (!where) return { review: 0, linked: 0 };
    const [row] = await this.db
      .select({
        review: sql<number>`(count(*) filter (where ${NEEDS_REVIEW}))::int`,
        linked: sql<number>`(count(*) filter (where ${not(NEEDS_REVIEW)}))::int`,
      })
      .from(schema.books)
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, schema.books.id))
      .leftJoin(state, and(eq(state.bookId, schema.books.id), eq(state.userId, userId)))
      .leftJoin(pending, and(eq(pending.bookId, schema.books.id), eq(pending.userId, userId)))
      .leftJoin(schema.userBookStatus, and(eq(schema.userBookStatus.bookId, schema.books.id), eq(schema.userBookStatus.userId, userId)))
      .where(where);
    return row ?? { review: 0, linked: 0 };
  }

  async find(
    userId: number,
    scope: StorygraphBookAccessScope,
    view: StorygraphLinkView,
    search: string | undefined,
    limit: number,
    offset: number,
  ): Promise<StorygraphLinkRow[]> {
    const where = this.where(scope, search);
    if (!where) return [];
    const rows = await this.db
      .select({
        bookId: schema.books.id,
        title: schema.bookMetadata.title,
        storygraphBookId: state.storygraphBookId,
        matchMethod: state.matchMethod,
        matchError: state.matchError,
      })
      .from(schema.books)
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, schema.books.id))
      .leftJoin(state, and(eq(state.bookId, schema.books.id), eq(state.userId, userId)))
      .leftJoin(pending, and(eq(pending.bookId, schema.books.id), eq(pending.userId, userId)))
      .leftJoin(schema.userBookStatus, and(eq(schema.userBookStatus.bookId, schema.books.id), eq(schema.userBookStatus.userId, userId)))
      .where(and(where, view === 'review' ? NEEDS_REVIEW : not(NEEDS_REVIEW)))
      .orderBy(
        ...(view === 'review' ? [sql`case when ${PROBLEM} then 0 else 1 end`] : []),
        asc(sql`lower(${schema.bookMetadata.title})`),
        asc(schema.books.id),
      )
      .limit(limit)
      .offset(offset);

    const authors = await this.firstAuthors(rows.map((row) => row.bookId));
    return rows.map((row) => ({ ...row, authorName: authors.get(row.bookId) ?? null }));
  }

  /** False when the book is no longer linked to that guess. */
  async confirm(userId: number, bookId: number, storygraphBookId: string): Promise<boolean> {
    const rows = await this.db
      .update(state)
      .set({ matchMethod: 'manual', updatedAt: new Date() })
      .where(and(eq(state.userId, userId), eq(state.bookId, bookId), eq(state.storygraphBookId, storygraphBookId), isNull(state.matchError)))
      .returning({ bookId: state.bookId });
    return rows.length > 0;
  }

  private async firstAuthors(bookIds: number[]): Promise<Map<number, string>> {
    if (bookIds.length === 0) return new Map();
    const rows = await this.db
      .select({ bookId: schema.bookAuthors.bookId, name: sql<string>`min(${schema.authors.name})` })
      .from(schema.bookAuthors)
      .innerJoin(schema.authors, eq(schema.authors.id, schema.bookAuthors.authorId))
      .where(inArray(schema.bookAuthors.bookId, bookIds))
      .groupBy(schema.bookAuthors.bookId);
    return new Map(rows.map((row) => [row.bookId, row.name]));
  }

  /** Books looked up on StoryGraph or given a link, and those being read now, which can be linked before any lookup. */
  private where(scope: StorygraphBookAccessScope, search: string | undefined): SQL | null {
    if (scope.accessibleLibraryIds?.length === 0) return null;
    return and(
      or(
        isNotNull(state.storygraphBookId),
        isNotNull(state.matchError),
        eq(state.syncError, 'no_match'),
        isNotNull(pending.bookId),
        inArray(schema.userBookStatus.status, ['reading', 'rereading']),
      ),
      scope.accessibleLibraryIds ? inArray(schema.books.libraryId, scope.accessibleLibraryIds) : undefined,
      ...(scope.contentFilters ? buildContentFilterClauses(scope.contentFilters, this.db) : []),
      search ? this.matches(search) : undefined,
    )!;
  }

  private matches(search: string): SQL {
    const pattern = buildSearchPattern(search);
    return or(
      accentInsensitiveIlike(schema.bookMetadata.title, pattern),
      exists(
        this.db
          .select({ one: sql`1` })
          .from(schema.bookAuthors)
          .innerJoin(schema.authors, eq(schema.authors.id, schema.bookAuthors.authorId))
          .where(and(eq(schema.bookAuthors.bookId, schema.books.id), accentInsensitiveIlike(schema.authors.name, pattern))),
      ),
    )!;
  }
}
