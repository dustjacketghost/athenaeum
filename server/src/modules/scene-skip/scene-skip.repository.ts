import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookFileTexts, bookFiles, sceneSkipScans, type NewSceneSkipScanRow, type SceneSkipScanRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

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

  async finish(textKey: string, values: Pick<SceneSkipScanRow, 'state' | 'scenes' | 'done' | 'error' | 'model' | 'costMicros'>): Promise<void> {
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

  /** Scans left running by a restart can never finish. */
  async failStale(): Promise<number> {
    const rows = await this.db
      .update(sceneSkipScans)
      .set({ state: 'failed', error: 'The server restarted during the scan.', finishedAt: sql`now()` })
      .where(eq(sceneSkipScans.state, 'running'))
      .returning({ textKey: sceneSkipScans.textKey });
    return rows.length;
  }
}
