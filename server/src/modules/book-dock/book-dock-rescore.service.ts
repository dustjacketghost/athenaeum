import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { APP_SETTING_KEYS } from '../../common/constants/app-settings.constants';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { BookDockFinalizeService } from './book-dock-finalize.service';
import { BOOK_DOCK_MATCH_RULES_VERSION, computeConfidenceBreakdown } from './book-dock-match-score';
import { BookDockGateway } from './book-dock.gateway';
import { BookDockRepository } from './book-dock.repository';

const EVENT = 'book_dock.rescore';
const BATCH_SIZE = 100;
export const RESCORE_DELAY_MS = 10_000;

/**
 * Fork. A match score is stored when a file is looked up, so a release that changes the scoring
 * would leave every waiting file with its old score. They are scored again once, from the details
 * already found. Nothing is looked up again and nothing is filed from here. The version is saved
 * when a pass completes, so an interrupted one runs again on the next start.
 */
@Injectable()
export class BookDockRescoreService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BookDockRescoreService.name);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly repo: BookDockRepository,
    private readonly finalize: BookDockFinalizeService,
    private readonly appSettings: AppSettingsService,
    private readonly gateway: BookDockGateway,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.running = this.rescoreIfRulesChanged().finally(() => {
        this.running = null;
      });
    }, RESCORE_DELAY_MS);
    this.timer.unref?.();
  }

  private async rescoreIfRulesChanged(): Promise<void> {
    const startedAt = Date.now();
    let scored = 0;
    let changed = 0;
    try {
      const stored = await this.appSettings.getValue(APP_SETTING_KEYS.BOOK_DOCK_MATCH_RULES_VERSION);
      if (stored === String(BOOK_DOCK_MATCH_RULES_VERSION)) return;
      this.logger.log(
        `[${EVENT}] [start] storedVersion=${stored ?? 'none'} currentVersion=${BOOK_DOCK_MATCH_RULES_VERSION} - match rules changed, scoring waiting files again`,
      );

      let afterId = 0;
      while (true) {
        // A hold set part-way through a person's filing would drop the file from the batch they chose.
        if (this.stopped || this.finalize.isPersonFiling()) {
          this.schedule();
          return;
        }
        const rows = await this.repo.findFilesToRescore(BATCH_SIZE, afterId);
        if (rows.length === 0) break;
        const updated: number[] = [];
        try {
          for (const row of rows) {
            const { score } = computeConfidenceBreakdown(row.embeddedMetadata ?? {}, row.fetchedMetadata ?? {}, row.fileName);
            if (score !== row.confidence && (await this.repo.replaceConfidence(row, score))) updated.push(row.id);
          }
        } finally {
          // A later pass skips a file that already has its new score, so its hold is reviewed now or never.
          if (updated.length > 0) this.finalize.reviewHolds(updated);
        }
        scored += rows.length;
        changed += updated.length;
        afterId = rows[rows.length - 1]!.id;
      }

      await this.appSettings.setValue(APP_SETTING_KEYS.BOOK_DOCK_MATCH_RULES_VERSION, String(BOOK_DOCK_MATCH_RULES_VERSION));
      if (changed > 0) this.gateway.emitChanged();
      this.logger.log(
        `[${EVENT}] [end] currentVersion=${BOOK_DOCK_MATCH_RULES_VERSION} durationMs=${Date.now() - startedAt} scored=${scored} changed=${changed} - waiting files scored again`,
      );
    } catch (error) {
      this.logger.warn(
        `[${EVENT}] [fail] currentVersion=${BOOK_DOCK_MATCH_RULES_VERSION} durationMs=${Date.now() - startedAt} scored=${scored} changed=${changed} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - waiting files could not be scored again`,
      );
    }
  }
}
