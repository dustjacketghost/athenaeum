import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { and, asc, eq, gt, isNotNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { appSettings, bookSeries } from '../../db/schema';
import { APP_SETTING_KEYS } from '../constants/app-settings.constants';
import { sanitizeLogValue } from '../utils/log-sanitize.utils';
import { SeriesExpectedCountService } from './series-expected-count.service';

type Db = NodePgDatabase<typeof schema>;

const BATCH_SIZE = 500;

/**
 * Fork: raises every stored series total that sits below a book number the library already holds,
 * once per database. Series added before totals followed the library kept reading "5 of 4" until
 * one of their books was saved again.
 *
 * The marker is written only after the last batch, so a restart mid-run starts over; every step
 * is idempotent, so that only costs time.
 */
@Injectable()
export class SeriesTotalLibraryRepairService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeriesTotalLibraryRepairService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly seriesExpectedCount: SeriesExpectedCountService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const event = 'series.totals_follow_library';
    const startedAt = Date.now();
    try {
      const result = await this.repairOnce();
      if (result === null) return;
      this.logger.log(
        `[${event}] [end] durationMs=${Date.now() - startedAt} checked=${result.checked} raised=${result.raised} - series totals raised to the highest owned book`,
      );
    } catch (err) {
      const errorClass = err instanceof Error ? err.name : 'Error';
      const errorMessage = sanitizeLogValue(err instanceof Error ? err.message : String(err));
      this.logger.warn(
        `[${event}] [fail] durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${errorMessage}" - series total repair failed`,
      );
    }
  }

  /** Returns what was checked and raised, or null when an earlier boot already did it. */
  async repairOnce(): Promise<{ checked: number; raised: number } | null> {
    const [marker] = await this.db
      .select({ key: appSettings.key })
      .from(appSettings)
      .where(eq(appSettings.key, APP_SETTING_KEYS.SERIES_TOTALS_FOLLOW_LIBRARY))
      .limit(1);
    if (marker) return null;

    let checked = 0;
    let raised = 0;
    let afterId = 0;
    for (;;) {
      const batch = await this.db
        .select({ id: bookSeries.id })
        .from(bookSeries)
        .where(and(isNotNull(bookSeries.expectedBookCount), gt(bookSeries.id, afterId)))
        .orderBy(asc(bookSeries.id))
        .limit(BATCH_SIZE);
      if (batch.length === 0) break;

      const ids = batch.map((row) => row.id);
      raised += await this.seriesExpectedCount.followLibraryNumbers(ids);
      checked += ids.length;
      afterId = ids[ids.length - 1]!;
    }

    await this.db
      .insert(appSettings)
      .values({ key: APP_SETTING_KEYS.SERIES_TOTALS_FOLLOW_LIBRARY, value: new Date().toISOString() })
      .onConflictDoNothing({ target: appSettings.key });
    return { checked, raised };
  }
}
