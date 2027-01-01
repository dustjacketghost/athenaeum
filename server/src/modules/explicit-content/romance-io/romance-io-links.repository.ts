import { Inject, Injectable } from '@nestjs/common';
import type { ContentFilterRules, RomanceIoLinksFilter, RomanceIoLinkView } from '@bookorbit/types';
import { and, asc, eq, exists, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { accentInsensitiveIlike, buildSearchPattern } from '../../../common/utils/accent-insensitive-search.utils';
import { buildContentFilterClauses } from '../../../common/utils/content-filter-sql.utils';
import { DB } from '../../../db';
import * as schema from '../../../db/schema';
import type { RomanceIoCheckRow } from '../../../db/schema';

type Db = NodePgDatabase<typeof schema>;

const checks = schema.romanceIoChecks;
const flags = schema.bookExplicitFlags;

/** What a person may see. `contentFilters` is absent for superusers. */
export interface RomanceIoLinksScope {
  libraryIds: number[];
  contentFilters: ContentFilterRules | undefined;
}

export interface RomanceIoLinkRow {
  bookId: number;
  title: string | null;
  authorName: string | null;
  ageGroupId: number | null;
  check: RomanceIoCheckRow;
}

/** A book someone or a scene skip scan already decided on gains nothing from a match. */
const UNDECIDED = or(isNull(flags.bookId), eq(flags.source, 'romance_io'))!;

const IN_VIEW: Record<RomanceIoLinkView, SQL> = {
  review: and(eq(checks.outcome, 'no_match'), isNull(checks.ignoredAt), UNDECIDED)!,
  linked: isNotNull(checks.romanceIoId),
  ignored: and(isNull(checks.romanceIoId), isNotNull(checks.ignoredAt))!,
};

/** Fork: the books Romance.io was asked about, as a list to go through. */
@Injectable()
export class RomanceIoLinksRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async count(scope: RomanceIoLinksScope, filter: RomanceIoLinksFilter): Promise<Record<RomanceIoLinkView, number>> {
    const none = { review: 0, linked: 0, ignored: 0 };
    if (scope.libraryIds.length === 0) return none;
    const of = (view: RomanceIoLinkView) => sql<number>`(count(*) filter (where ${IN_VIEW[view]}))::int`;
    const [row] = await this.db
      .select({ review: of('review'), linked: of('linked'), ignored: of('ignored') })
      .from(checks)
      .innerJoin(schema.books, eq(schema.books.id, checks.bookId))
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, checks.bookId))
      .leftJoin(flags, eq(flags.bookId, checks.bookId))
      .leftJoin(schema.bookAgeGroups, eq(schema.bookAgeGroups.bookId, checks.bookId))
      .where(this.where(scope, filter));
    return row ?? none;
  }

  async find(
    scope: RomanceIoLinksScope,
    view: RomanceIoLinkView,
    filter: RomanceIoLinksFilter,
    limit: number,
    offset: number,
  ): Promise<RomanceIoLinkRow[]> {
    if (scope.libraryIds.length === 0) return [];
    const rows = await this.db
      .select({ bookId: checks.bookId, title: schema.bookMetadata.title, ageGroupId: schema.bookAgeGroups.ageGroupId, check: checks })
      .from(checks)
      .innerJoin(schema.books, eq(schema.books.id, checks.bookId))
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, checks.bookId))
      .leftJoin(flags, eq(flags.bookId, checks.bookId))
      .leftJoin(schema.bookAgeGroups, eq(schema.bookAgeGroups.bookId, checks.bookId))
      .where(and(this.where(scope, filter), IN_VIEW[view]))
      .orderBy(asc(sql`lower(${schema.bookMetadata.title})`), asc(checks.bookId))
      .limit(limit)
      .offset(offset);
    const authors = await this.firstAuthors(rows.map((row) => row.bookId));
    return rows.map((row) => ({ ...row, authorName: authors.get(row.bookId) ?? null }));
  }

  /** Sets books aside, or brings them back. Only books in the list the change is made from are touched. */
  async setIgnored(scope: RomanceIoLinksScope, ignored: boolean, which: { bookIds: number[] } | { filter: RomanceIoLinksFilter }): Promise<number> {
    if (scope.libraryIds.length === 0) return 0;
    const books = this.db
      .select({ id: checks.bookId })
      .from(checks)
      .innerJoin(schema.books, eq(schema.books.id, checks.bookId))
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, checks.bookId))
      .leftJoin(flags, eq(flags.bookId, checks.bookId))
      .leftJoin(schema.bookAgeGroups, eq(schema.bookAgeGroups.bookId, checks.bookId))
      .where(
        and(
          this.where(scope, 'filter' in which ? which.filter : {}),
          IN_VIEW[ignored ? 'review' : 'ignored'],
          'bookIds' in which ? inArray(checks.bookId, which.bookIds) : undefined,
        ),
      );
    const result = await this.db
      .update(checks)
      .set({ ignoredAt: ignored ? new Date() : null })
      .where(inArray(checks.bookId, books));
    return result.rowCount ?? 0;
  }

  private where(scope: RomanceIoLinksScope, filter: RomanceIoLinksFilter): SQL {
    const search = filter.q?.trim();
    return and(
      eq(schema.books.status, 'present'),
      inArray(schema.books.libraryId, scope.libraryIds),
      ...(scope.contentFilters ? buildContentFilterClauses(scope.contentFilters, this.db) : []),
      filter.ageGroupId ? eq(schema.bookAgeGroups.ageGroupId, filter.ageGroupId) : undefined,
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

  private async firstAuthors(bookIds: number[]): Promise<Map<number, string>> {
    if (bookIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([schema.bookAuthors.bookId], { bookId: schema.bookAuthors.bookId, name: schema.authors.name })
      .from(schema.bookAuthors)
      .innerJoin(schema.authors, eq(schema.authors.id, schema.bookAuthors.authorId))
      .where(inArray(schema.bookAuthors.bookId, bookIds))
      .orderBy(schema.bookAuthors.bookId, schema.bookAuthors.displayOrder);
    return new Map(rows.map((row) => [row.bookId, row.name]));
  }
}
