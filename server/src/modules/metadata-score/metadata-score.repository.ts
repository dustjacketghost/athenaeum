import { Inject, Injectable } from '@nestjs/common';
import { AUDIO_FORMAT_LIST } from '@bookorbit/types';
import { and, asc, count, eq, gt, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookAuthors, bookCommunityRatings, bookGenres, bookMetadata, bookNarrators, bookTags } from '../../db/schema';
import type { ScoreData } from './metadata-score.scorer';

type Db = NodePgDatabase<typeof schema>;

const AUDIO_FORMATS_SQL = sql.join(
  AUDIO_FORMAT_LIST.map((format) => sql`${format}`),
  sql`, `,
);

export const METADATA_SCORE_BASE_SELECT = {
  title: bookMetadata.title,
  subtitle: bookMetadata.subtitle,
  description: bookMetadata.description,
  isbn10: bookMetadata.isbn10,
  isbn13: bookMetadata.isbn13,
  publisher: bookMetadata.publisher,
  publishedYear: bookMetadata.publishedYear,
  editionName: bookMetadata.editionName,
  originalPublishedYear: bookMetadata.originalPublishedYear,
  language: bookMetadata.language,
  pageCount: bookMetadata.pageCount,
  seriesName: bookMetadata.seriesName,
  seriesIndex: bookMetadata.seriesIndex,
  // Fork: the main series' total and kind. Spelled out with its table for the same reason as hasM4b below.
  seriesTotal: sql<number | null>`(select s.expected_book_count from book_series s where s.id = book_metadata.series_id)`.mapWith(Number),
  seriesKind: sql<string | null>`(select s.kind from book_series s where s.id = book_metadata.series_id)`,
  rating: bookMetadata.rating,
  coverSource: bookMetadata.coverSource,
  googleBooksId: bookMetadata.googleBooksId,
  goodreadsId: bookMetadata.goodreadsId,
  amazonId: bookMetadata.amazonId,
  hardcoverId: bookMetadata.hardcoverId,
  openLibraryId: bookMetadata.openLibraryId,
  itunesId: bookMetadata.itunesId,
  koboId: bookMetadata.koboId,
  aladinId: bookMetadata.aladinId,
  // Fork: audiobook chapters, scored only for a book with an M4B file.
  chapterCount: sql<number>`coalesce(${bookMetadata.chapterCount}, 0)`.mapWith(Number),
  numberedChapterCount: sql<number>`coalesce(${bookMetadata.numberedChapterCount}, 0)`.mapWith(Number),
  chaptersSource: bookMetadata.chaptersSource,
  // Spelled out with its table: in a one-table select Drizzle prints the column bare, and inside this subquery a bare
  // book_id is the file's own, which made every book count as having an M4B once any book did.
  hasM4b: sql<boolean>`exists (select 1 from book_files f where f.book_id = book_metadata.book_id and lower(f.format) = 'm4b')`.mapWith(Boolean),
  // Fork: page count is not scored for a book whose content files are audio only. Mirrors pageCountApplies.
  audioOnly:
    sql<boolean>`(exists (select 1 from book_files f where f.book_id = book_metadata.book_id and f.role = 'content' and lower(trim(f.format)) in (${AUDIO_FORMATS_SQL})) and not exists (select 1 from book_files f where f.book_id = book_metadata.book_id and f.role = 'content' and coalesce(trim(f.format), '') <> '' and lower(trim(f.format)) not in (${AUDIO_FORMATS_SQL})))`.mapWith(
      Boolean,
    ),
  // Fork: narrators are scored only for a book with an audiobook file. Mirrors narratorsApply.
  hasAudio:
    sql<boolean>`exists (select 1 from book_files f where f.book_id = book_metadata.book_id and f.role = 'content' and lower(trim(f.format)) in (${AUDIO_FORMATS_SQL}))`.mapWith(
      Boolean,
    ),
  // Fork: a book has at most one age group.
  hasAgeGroup: sql<boolean>`exists (select 1 from book_age_groups a where a.book_id = book_metadata.book_id)`.mapWith(Boolean),
} as const;

// Fork: a stored 0 means the site lists the book but nobody has rated it yet; those are counted apart so the score can skip the field.
const COMMUNITY_RATING_COUNTS = {
  rated: sql<number>`count(*) filter (where ${bookCommunityRatings.rating} > 0)`.mapWith(Number),
  unrated: sql<number>`count(*) filter (where ${bookCommunityRatings.rating} <= 0)`.mapWith(Number),
};

export type ScorePage = {
  rows: { bookId: number; data: ScoreData }[];
  nextCursor: number | null;
};

@Injectable()
export class MetadataScoreRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async loadScoreData(bookId: number): Promise<ScoreData | null> {
    const [metaRow] = await this.db.select(METADATA_SCORE_BASE_SELECT).from(bookMetadata).where(eq(bookMetadata.bookId, bookId)).limit(1);
    if (!metaRow) return null;

    const [[{ authorCount }], [{ genreCount }], [{ tagCount }], [communityRatings], [{ narratorCount }]] = await Promise.all([
      this.db.select({ authorCount: count() }).from(bookAuthors).where(eq(bookAuthors.bookId, bookId)),
      this.db.select({ genreCount: count() }).from(bookGenres).where(eq(bookGenres.bookId, bookId)),
      this.db.select({ tagCount: count() }).from(bookTags).where(eq(bookTags.bookId, bookId)),
      this.db.select(COMMUNITY_RATING_COUNTS).from(bookCommunityRatings).where(eq(bookCommunityRatings.bookId, bookId)),
      this.db.select({ narratorCount: count() }).from(bookNarrators).where(eq(bookNarrators.bookId, bookId)),
    ]);

    return {
      ...metaRow,
      authorCount: Number(authorCount),
      genreCount: Number(genreCount),
      tagCount: Number(tagCount),
      communityRatingCount: communityRatings?.rated ?? 0,
      unratedCommunityRatingCount: communityRatings?.unrated ?? 0,
      narratorCount: Number(narratorCount),
    };
  }

  async loadScoreDataPage(afterBookId: number | null, pageSize: number): Promise<ScorePage> {
    const selectShape = { bookId: bookMetadata.bookId, ...METADATA_SCORE_BASE_SELECT };
    const metaRows =
      afterBookId === null
        ? await this.db.select(selectShape).from(bookMetadata).orderBy(asc(bookMetadata.bookId)).limit(pageSize)
        : await this.db
            .select(selectShape)
            .from(bookMetadata)
            .where(gt(bookMetadata.bookId, afterBookId))
            .orderBy(asc(bookMetadata.bookId))
            .limit(pageSize);

    if (metaRows.length === 0) {
      return { rows: [], nextCursor: null };
    }

    const bookIds = metaRows.map((row) => row.bookId);
    const [authorCounts, genreCounts, tagCounts, communityRatingCounts, narratorCounts] = await Promise.all([
      this.db
        .select({ bookId: bookAuthors.bookId, cnt: count() })
        .from(bookAuthors)
        .where(inArray(bookAuthors.bookId, bookIds))
        .groupBy(bookAuthors.bookId),
      this.db
        .select({ bookId: bookGenres.bookId, cnt: count() })
        .from(bookGenres)
        .where(inArray(bookGenres.bookId, bookIds))
        .groupBy(bookGenres.bookId),
      this.db.select({ bookId: bookTags.bookId, cnt: count() }).from(bookTags).where(inArray(bookTags.bookId, bookIds)).groupBy(bookTags.bookId),
      this.db
        .select({ bookId: bookCommunityRatings.bookId, ...COMMUNITY_RATING_COUNTS })
        .from(bookCommunityRatings)
        .where(inArray(bookCommunityRatings.bookId, bookIds))
        .groupBy(bookCommunityRatings.bookId),
      this.db
        .select({ bookId: bookNarrators.bookId, cnt: count() })
        .from(bookNarrators)
        .where(inArray(bookNarrators.bookId, bookIds))
        .groupBy(bookNarrators.bookId),
    ]);

    const authorMap = new Map(authorCounts.map((row) => [row.bookId, Number(row.cnt)]));
    const genreMap = new Map(genreCounts.map((row) => [row.bookId, Number(row.cnt)]));
    const tagMap = new Map(tagCounts.map((row) => [row.bookId, Number(row.cnt)]));
    const communityRatingMap = new Map(communityRatingCounts.map((row) => [row.bookId, row]));
    const narratorMap = new Map(narratorCounts.map((row) => [row.bookId, Number(row.cnt)]));

    const rows = metaRows.map((row) => ({
      bookId: row.bookId,
      data: {
        ...row,
        authorCount: authorMap.get(row.bookId) ?? 0,
        genreCount: genreMap.get(row.bookId) ?? 0,
        tagCount: tagMap.get(row.bookId) ?? 0,
        communityRatingCount: communityRatingMap.get(row.bookId)?.rated ?? 0,
        unratedCommunityRatingCount: communityRatingMap.get(row.bookId)?.unrated ?? 0,
        narratorCount: narratorMap.get(row.bookId) ?? 0,
      },
    }));

    return {
      rows,
      nextCursor: rows[rows.length - 1]?.bookId ?? null,
    };
  }

  /** Fork. A page of the books whose main series is one of `seriesIds`, the books whose score reads that series' total. */
  async findBookIdsInMainSeries(seriesIds: readonly number[], afterBookId: number, pageSize: number): Promise<number[]> {
    if (seriesIds.length === 0) return [];
    const rows = await this.db
      .select({ bookId: bookMetadata.bookId })
      .from(bookMetadata)
      .where(and(inArray(bookMetadata.seriesId, [...seriesIds]), gt(bookMetadata.bookId, afterBookId)))
      .orderBy(asc(bookMetadata.bookId))
      .limit(pageSize);
    return rows.map((row) => row.bookId);
  }

  /** Fork. `updatedAt` stays put: a new score is not an edit, and Kobo sync sends a book again whenever it moves. */
  async updateMetadataScore(bookId: number, score: number): Promise<void> {
    await this.db
      .update(bookMetadata)
      .set({ metadataScore: score, updatedAt: sql`${bookMetadata.updatedAt}` })
      .where(eq(bookMetadata.bookId, bookId));
  }
}
