import { Inject, Injectable } from '@nestjs/common';
import { inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { STORY_GUIDE_FEATURE } from '@bookorbit/types';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { storyRecaps, type NewStoryRecapRow, type StoryRecapRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export interface BookSeriesPlace {
  seriesId: number;
  seriesName: string;
  seriesIndex: string | null;
}

/** A finished story guide that can stand in for a book: on one of its own files, or a linked edition's. */
export interface GuideSource {
  forBookId: number;
  sourceBookId: number;
  fileId: number;
  textKey: string;
  builtAt: Date;
}

type RawGuideSource = {
  for_book_id: number;
  source_book_id: number;
  file_id: number;
  text_key: string;
  built_at: Date | string;
};

/** Series a book is in, at most this many, main series first. */
const MAX_SERIES = 3;

@Injectable()
export class StoryRecapRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async seriesOf(bookId: number): Promise<BookSeriesPlace[]> {
    const result = await this.db.execute<{ series_id: number; series_name: string; series_index: string | null }>(sql`
      select m.series_id, s.name as series_name, m.series_index
      from book_series_memberships m
      join book_series s on s.id = m.series_id
      where m.book_id = ${bookId}
      order by m.display_order
      limit ${MAX_SERIES}`);
    return result.rows.map((row) => ({ seriesId: row.series_id, seriesName: row.series_name, seriesIndex: row.series_index }));
  }

  async title(bookId: number): Promise<string | null> {
    const result = await this.db.execute<{ title: string | null }>(sql`select title from book_metadata where book_id = ${bookId}`);
    return result.rows[0]?.title ?? null;
  }

  /**
   * Every finished guide on the books' own text files or their linked editions' ones, each book's own
   * first, newest first. A book has a handful of files at most, so this stays small.
   */
  async guideSources(bookIds: readonly number[]): Promise<GuideSource[]> {
    if (bookIds.length === 0) return [];
    const ids = sql.join(
      bookIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const result = await this.db.execute<RawGuideSource>(sql`
      with wanted as (
        select unnest(array[${ids}]::int[]) as book_id
      ),
      sources as (
        select w.book_id as for_book_id, w.book_id as source_book_id from wanted w
        union
        select w.book_id, other.book_id
        from wanted w
        join book_links own on own.book_id = w.book_id
        join book_links other on other.group_id = own.group_id and other.book_id <> w.book_id
      )
      select s.for_book_id, s.source_book_id, f.id as file_id, t.text_key, a.built_at
      from sources s
      join book_files f on f.book_id = s.source_book_id and f.role in ('content', 'primary')
      join book_file_texts t on t.file_id = f.id and t.text_key is not null
      join ai_artifacts a on a.feature = ${STORY_GUIDE_FEATURE} and a.subject_key = t.text_key
      order by s.for_book_id, (s.source_book_id = s.for_book_id) desc, a.built_at desc, f.id`);
    return result.rows.map((row) => ({
      forBookId: row.for_book_id,
      sourceBookId: row.source_book_id,
      fileId: row.file_id,
      textKey: row.text_key,
      builtAt: new Date(row.built_at),
    }));
  }

  async recaps(textKeys: readonly string[]): Promise<Map<string, StoryRecapRow>> {
    if (textKeys.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(storyRecaps)
      .where(inArray(storyRecaps.textKey, [...textKeys]));
    return new Map(rows.map((row) => [row.textKey, row]));
  }

  async saveRecap(row: NewStoryRecapRow): Promise<StoryRecapRow> {
    const [saved] = await this.db
      .insert(storyRecaps)
      .values(row)
      .onConflictDoUpdate({
        target: storyRecaps.textKey,
        set: { guideBuiltAt: row.guideBuiltAt, text: row.text, model: row.model, costMicros: row.costMicros, writtenAt: sql`now()` },
      })
      .returning();
    return saved!;
  }
}
