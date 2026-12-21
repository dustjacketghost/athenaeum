import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, inArray, notExists, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias } from 'drizzle-orm/pg-core';

import type { SceneSkipListSort } from '@bookorbit/types';

import { accentInsensitiveIlike, buildSearchPattern, escapeLikePattern } from '../../common/utils/accent-insensitive-search.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import {
  ageGroups,
  bookFileTexts,
  bookFiles,
  sceneSkipQueue,
  sceneSkipScans,
  type NewSceneSkipScanRow,
  type SceneSkipQueueRow,
  type SceneSkipScanRow,
} from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

const scanned = alias(sceneSkipScans, 'scanned');
const bookFilesWithScenes = alias(bookFiles, 'book_files_with_scenes');

/** What the scan rule looks at for one book. */
export interface SceneSkipRuleFacts {
  bookId: number;
  explicit: boolean;
  ageGroupId: number | null;
  /** Whether a genre or tag of the book contains one of the rule's words. */
  wordMatch: boolean;
}

/** One book's text as far as an estimate needs it, before anything is read. */
export interface SceneSkipBookText {
  bookId: number;
  fileId: number;
  format: string | null;
  role: string;
  textKey: string | null;
  /** Words in the cached text; 0 when the file has not been read yet. */
  words: number;
  pageCount: number | null;
  scanState: string | null;
}

export interface SceneSkipCostHistory {
  scans: number;
  costMicros: number;
  chars: number;
}

export interface SceneSkipListFilter {
  search: string | null;
  sort: SceneSkipListSort;
  direction: 'asc' | 'desc';
  offset: number;
  limit: number;
}

export interface SceneSkipListRow {
  key: string;
  bookId: number | null;
  fileId: number | null;
  title: string | null;
  state: string;
  scenes: number;
  done: number;
  total: number;
  model: string | null;
  costMicros: number | null;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  startedBy: string | null;
}

interface RawListRow extends Record<string, unknown> {
  key: string;
  book_id: number | null;
  file_id: number | null;
  title: string | null;
  state: string;
  scenes: number;
  done: number;
  total: number;
  model: string | null;
  cost_micros: string | number | null;
  error: string | null;
  started_at: string | Date;
  finished_at: string | Date | null;
  started_by: string | null;
}

const SCENE_COUNT = sql`jsonb_array_length(s.scenes)`;

const LIST_SORTS: Record<SceneSkipListSort, SQL> = {
  scanned: sql`coalesce(s.finished_at, s.started_at)`,
  title: sql`lower(m.title)`,
  cost: sql`s.cost_micros`,
  scenes: SCENE_COUNT,
};

function nullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export interface SceneSkipBookFile {
  id: number;
  format: string | null;
  role: string;
}

@Injectable()
export class SceneSkipRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  files(bookId: number): Promise<SceneSkipBookFile[]> {
    return this.db
      .select({ id: bookFiles.id, format: bookFiles.format, role: bookFiles.role })
      .from(bookFiles)
      .where(eq(bookFiles.bookId, bookId))
      .orderBy(asc(bookFiles.sortOrder), asc(bookFiles.id));
  }

  async find(textKey: string): Promise<SceneSkipScanRow | null> {
    const [row] = await this.db.select().from(sceneSkipScans).where(eq(sceneSkipScans.textKey, textKey)).limit(1);
    return row ?? null;
  }

  /**
   * Starts a scan unless one is running: a failed one is replaced, and a finished one only when
   * [again]. Null when another request got there first.
   */
  async start(row: NewSceneSkipScanRow, again: boolean): Promise<SceneSkipScanRow | null> {
    const [saved] = await this.db
      .insert(sceneSkipScans)
      .values(row)
      .onConflictDoUpdate({
        target: sceneSkipScans.textKey,
        set: {
          state: row.state,
          scenes: [],
          sections: row.sections ?? [],
          done: 0,
          missed: null,
          total: row.total ?? 0,
          error: null,
          model: null,
          costMicros: null,
          startedBy: row.startedBy ?? null,
          startedAt: sql`now()`,
          finishedAt: null,
        },
        setWhere: again ? sql`${sceneSkipScans.state} <> 'running'` : sql`${sceneSkipScans.state} = 'failed'`,
      })
      .returning();
    return saved ?? null;
  }

  async progress(textKey: string, done: number): Promise<void> {
    await this.db
      .update(sceneSkipScans)
      .set({ done })
      .where(and(eq(sceneSkipScans.textKey, textKey), eq(sceneSkipScans.state, 'running')));
  }

  async finish(
    textKey: string,
    values: Pick<SceneSkipScanRow, 'state' | 'scenes' | 'done' | 'error' | 'model' | 'costMicros'> & Partial<Pick<SceneSkipScanRow, 'missed'>>,
  ): Promise<void> {
    await this.db
      .update(sceneSkipScans)
      .set({ ...values, finishedAt: sql`now()` })
      .where(eq(sceneSkipScans.textKey, textKey));
  }

  /** Fork. Every book file holding this text, so all copies of it share the scan's result. */
  filesWithText(textKey: string): Promise<{ bookId: number; fileId: number }[]> {
    return this.db
      .select({ bookId: bookFiles.bookId, fileId: bookFiles.id })
      .from(bookFileTexts)
      .innerJoin(bookFiles, eq(bookFiles.id, bookFileTexts.fileId))
      .where(eq(bookFileTexts.textKey, textKey));
  }

  /** Fork. Every book file whose text a finished scan found scenes in. */
  filesWithScenes(): Promise<{ bookId: number; fileId: number }[]> {
    return this.db
      .select({ bookId: bookFiles.bookId, fileId: bookFiles.id })
      .from(sceneSkipScans)
      .innerJoin(bookFileTexts, eq(bookFileTexts.textKey, sceneSkipScans.textKey))
      .innerJoin(bookFiles, eq(bookFiles.id, bookFileTexts.fileId))
      .where(and(eq(sceneSkipScans.state, 'ready'), gt(sql`jsonb_array_length(${sceneSkipScans.scenes})`, 0)));
  }

  /**
   * Fork. Book files whose finished scan read every passage and found no scenes, with when it started,
   * leaving out books with any file whose scan did find scenes. One text, or every scan when none is given.
   * Scans from before missed passages were counted have none recorded and count as complete.
   */
  async filesWithoutScenes(textKey?: string): Promise<{ bookId: number; fileId: number; scannedAt: Date }[]> {
    const hasScenes = this.db
      .select({ one: sql`1` })
      .from(sceneSkipScans)
      .innerJoin(bookFileTexts, eq(bookFileTexts.textKey, sceneSkipScans.textKey))
      .innerJoin(bookFilesWithScenes, eq(bookFilesWithScenes.id, bookFileTexts.fileId))
      .where(
        and(
          eq(bookFilesWithScenes.bookId, bookFiles.bookId),
          eq(sceneSkipScans.state, 'ready'),
          gt(sql`jsonb_array_length(${sceneSkipScans.scenes})`, 0),
        ),
      );
    return this.db
      .select({ bookId: bookFiles.bookId, fileId: bookFiles.id, scannedAt: scanned.startedAt })
      .from(scanned)
      .innerJoin(bookFileTexts, eq(bookFileTexts.textKey, scanned.textKey))
      .innerJoin(bookFiles, eq(bookFiles.id, bookFileTexts.fileId))
      .where(
        and(
          eq(scanned.state, 'ready'),
          eq(sql`jsonb_array_length(${scanned.scenes})`, 0),
          sql`coalesce(${scanned.missed}, 0) = 0`,
          textKey === undefined ? undefined : eq(scanned.textKey, textKey),
          notExists(hasScenes),
        ),
      );
  }

  /** Scans left running by a restart can never finish. */
  async failStale(): Promise<number> {
    const rows = await this.db
      .update(sceneSkipScans)
      .set({ state: 'failed', error: 'The server restarted during the scan.', finishedAt: sql`now()` })
      .where(eq(sceneSkipScans.state, 'running'))
      .returning({ textKey: sceneSkipScans.textKey });
    return rows.length;
  }

  /** Fork. The age groups with these names, ignoring case, for the rule a server starts with. */
  async ageGroupIdsNamed(names: readonly string[]): Promise<number[]> {
    if (names.length === 0) return [];
    const rows = await this.db
      .select({ id: ageGroups.id })
      .from(ageGroups)
      .where(
        inArray(
          sql`lower(${ageGroups.name})`,
          names.map((name) => name.toLowerCase()),
        ),
      )
      .orderBy(asc(ageGroups.position));
    return rows.map((row) => row.id);
  }

  /** Fork. What the scan rule needs to know about each book, in one round trip. */
  async ruleFacts(bookIds: readonly number[], words: readonly string[]): Promise<SceneSkipRuleFacts[]> {
    if (bookIds.length === 0) return [];
    const patterns = words.map((word) => `%${escapeLikePattern(word.trim())}%`).filter((pattern) => pattern !== '%%');
    const anyPattern =
      patterns.length === 0
        ? null
        : sql`any(array[${sql.join(
            patterns.map((pattern) => sql`${pattern}`),
            sql`, `,
          )}]::text[])`;
    const wordMatch = anyPattern
      ? sql`exists (select 1 from book_genres bg join genres g on g.id = bg.genre_id where bg.book_id = b.id and g.name ilike ${anyPattern})
          or exists (select 1 from book_tags bt join tags t on t.id = bt.tag_id where bt.book_id = b.id and t.name ilike ${anyPattern})`
      : sql`true`;
    const ids = sql.join(
      bookIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const result = await this.db.execute<{ book_id: number; explicit: boolean; age_group_id: number | null; word_match: boolean }>(sql`
      select b.id as book_id,
        coalesce(e.explicit, false) as explicit,
        a.age_group_id,
        (${wordMatch}) as word_match
      from books b
      left join book_explicit_flags e on e.book_id = b.id
      left join book_age_groups a on a.book_id = b.id
      where b.id in (${ids})`);
    return result.rows.map((row) => ({
      bookId: Number(row.book_id),
      explicit: row.explicit === true,
      ageGroupId: row.age_group_id === null ? null : Number(row.age_group_id),
      wordMatch: row.word_match === true,
    }));
  }

  /**
   * Fork. Every content file of these books in a text format, with what is known of its text
   * without reading it: the cached word count and text key, the book's page count, and the state
   * of a kept scan of that text.
   */
  async bookTexts(bookIds: readonly number[]): Promise<SceneSkipBookText[]> {
    if (bookIds.length === 0) return [];
    const ids = sql.join(
      bookIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const result = await this.db.execute<{
      book_id: number;
      file_id: number;
      format: string | null;
      role: string;
      text_key: string | null;
      words: number | null;
      page_count: number | null;
      scan_state: string | null;
    }>(sql`
      select f.book_id, f.id as file_id, f.format, f.role, t.text_key, t.words, m.page_count, s.state as scan_state
      from book_files f
      left join book_file_texts t on t.file_id = f.id
      left join book_metadata m on m.book_id = f.book_id
      left join scene_skip_scans s on s.text_key = t.text_key
      where f.book_id in (${ids})
      order by f.book_id, f.sort_order, f.id`);
    return result.rows.map((row) => ({
      bookId: Number(row.book_id),
      fileId: Number(row.file_id),
      format: row.format,
      role: row.role,
      textKey: row.text_key,
      words: Number(row.words ?? 0),
      pageCount: nullableNumber(row.page_count),
      scanState: row.scan_state,
    }));
  }

  /** Fork. What finished scans on this model cost, against how much text they read. */
  async costHistory(model: string): Promise<SceneSkipCostHistory> {
    const result = await this.db.execute<{ scans: number; cost_micros: string | number | null; chars: string | number | null }>(sql`
      select count(*)::int as scans, sum(s.cost_micros) as cost_micros,
        sum((select coalesce(sum((x ->> 'chars')::bigint), 0) from jsonb_array_elements(s.sections) x)) as chars
      from scene_skip_scans s
      where s.state = 'ready' and s.model = ${model} and s.cost_micros is not null`);
    const row = result.rows[0];
    return { scans: row?.scans ?? 0, costMicros: nullableNumber(row?.cost_micros) ?? 0, chars: nullableNumber(row?.chars) ?? 0 };
  }

  /**
   * Fork. One page of scans with the book each read. Copies of one text share a scan, so each is
   * shown with its lowest file id.
   */
  async list(filter: SceneSkipListFilter): Promise<{ rows: SceneSkipListRow[]; total: number }> {
    const search = filter.search ? sql`where ${accentInsensitiveIlike(sql`m.title`, buildSearchPattern(filter.search))}` : sql``;
    const from = sql`
      from scene_skip_scans s
      left join lateral (
        select t.file_id, f.book_id
        from book_file_texts t
        join book_files f on f.id = t.file_id
        where t.text_key = s.text_key
        order by t.file_id
        limit 1
      ) source on true
      left join book_metadata m on m.book_id = source.book_id
      left join users u on u.id = s.started_by
      ${search}`;
    const direction = filter.direction === 'asc' ? sql`asc` : sql`desc`;
    const [page, counted] = await Promise.all([
      this.db.execute<RawListRow>(sql`
        select s.text_key as key, source.book_id, source.file_id, m.title, s.state, ${SCENE_COUNT} as scenes, s.done, s.total,
          s.model, s.cost_micros, s.error, s.started_at, s.finished_at, coalesce(nullif(u.name, ''), u.username) as started_by
        ${from}
        order by ${LIST_SORTS[filter.sort]} ${direction} nulls last, s.text_key
        limit ${filter.limit} offset ${filter.offset}`),
      this.db.execute<{ total: number }>(sql`select count(*)::int as total ${from}`),
    ]);
    return {
      rows: page.rows.map((row) => ({
        key: row.key,
        bookId: row.book_id === null ? null : Number(row.book_id),
        fileId: row.file_id === null ? null : Number(row.file_id),
        title: row.title,
        state: row.state,
        scenes: Number(row.scenes),
        done: Number(row.done),
        total: Number(row.total),
        model: row.model,
        costMicros: nullableNumber(row.cost_micros),
        error: row.error,
        startedAt: toDate(row.started_at),
        finishedAt: row.finished_at === null ? null : toDate(row.finished_at),
        startedBy: row.started_by,
      })),
      total: counted.rows[0]?.total ?? 0,
    };
  }

  /** Fork. Counts and spending over every scan, and each model's average. */
  async summary() {
    const [totals, models] = await Promise.all([
      this.db.execute<{
        scans: number;
        ready: number;
        failed: number;
        running: number;
        with_scenes: number;
        cost_micros: string | number | null;
        median_cost_micros: string | number | null;
      }>(sql`
        select count(*)::int as scans,
          count(*) filter (where state = 'ready')::int as ready,
          count(*) filter (where state = 'failed')::int as failed,
          count(*) filter (where state = 'running')::int as running,
          count(*) filter (where state = 'ready' and jsonb_array_length(scenes) > 0)::int as with_scenes,
          coalesce(sum(cost_micros), 0) as cost_micros,
          percentile_cont(0.5) within group (order by cost_micros) filter (where state = 'ready' and cost_micros is not null) as median_cost_micros
        from scene_skip_scans`),
      this.db.execute<{ model: string; scans: number; average_cost_micros: string | number | null }>(sql`
        select model, count(*)::int as scans, avg(cost_micros) filter (where state = 'ready') as average_cost_micros
        from scene_skip_scans
        where model is not null
        group by model
        order by scans desc, model`),
    ]);
    const row = totals.rows[0];
    return {
      scans: row?.scans ?? 0,
      ready: row?.ready ?? 0,
      failed: row?.failed ?? 0,
      running: row?.running ?? 0,
      withScenes: row?.with_scenes ?? 0,
      costMicros: nullableNumber(row?.cost_micros) ?? 0,
      medianCostMicros: nullableNumber(row?.median_cost_micros),
      models: models.rows.map((model) => ({
        model: model.model,
        scans: model.scans,
        averageCostMicros: nullableNumber(model.average_cost_micros),
      })),
    };
  }

  /** Fork. Adds books to the scan queue; a book already waiting keeps its place. Returns how many were added. */
  async enqueue(rows: readonly { bookId: number; fileId: number; requestedBy: number }[]): Promise<number> {
    if (rows.length === 0) return 0;
    const added = await this.db
      .insert(sceneSkipQueue)
      .values([...rows])
      .onConflictDoNothing({ target: sceneSkipQueue.bookId })
      .returning({ bookId: sceneSkipQueue.bookId });
    return added.length;
  }

  /** Fork. The book that has waited longest. */
  async nextQueued(): Promise<SceneSkipQueueRow | null> {
    const [row] = await this.db.select().from(sceneSkipQueue).orderBy(asc(sceneSkipQueue.createdAt), asc(sceneSkipQueue.bookId)).limit(1);
    return row ?? null;
  }

  async dequeue(bookId: number): Promise<void> {
    await this.db.delete(sceneSkipQueue).where(eq(sceneSkipQueue.bookId, bookId));
  }

  async clearQueue(): Promise<number> {
    const rows = await this.db.delete(sceneSkipQueue).returning({ bookId: sceneSkipQueue.bookId });
    return rows.length;
  }

  async queuedAmong(bookIds: readonly number[]): Promise<Set<number>> {
    if (bookIds.length === 0) return new Set();
    const rows = await this.db
      .select({ bookId: sceneSkipQueue.bookId })
      .from(sceneSkipQueue)
      .where(inArray(sceneSkipQueue.bookId, [...bookIds]));
    return new Set(rows.map((row) => row.bookId));
  }

  async queuedCount(): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)::int` }).from(sceneSkipQueue);
    return row?.count ?? 0;
  }
}
