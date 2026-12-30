import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { isMetadataScoreFieldScoring } from '@bookorbit/types';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { MetadataRecalculationTrigger, MetadataScoreService } from '../metadata-score/metadata-score.service';
import { FirstPublishedRepository } from './first-published.repository';

const BATCH_SIZE = 500;
const EVENT = 'book.first_published_backfill';
export const FIRST_PUBLISHED_FILLED_KEY = 'first_published_filled_v1';

/**
 * Fork: fills First published from the published year for books added before the Library Dock did it.
 * Runs once per installation, so a year someone clears afterwards stays cleared. A pass that fails
 * leaves the marker unset and carries on at the next start with the books still blank.
 */
@Injectable()
export class FirstPublishedBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(FirstPublishedBackfillService.name);

  constructor(
    private readonly repository: FirstPublishedRepository,
    private readonly appSettings: AppSettingsService,
    private readonly metadataScore: MetadataScoreService,
    private readonly bookChanges: BookChangesService,
  ) {}

  onApplicationBootstrap(): void {
    void this.run();
  }

  async run(): Promise<void> {
    const startedAt = Date.now();
    let filled = 0;
    try {
      if (await this.appSettings.getValue(FIRST_PUBLISHED_FILLED_KEY)) return;
      this.logger.log(`[${EVENT}] [start] batchSize=${BATCH_SIZE} - filling blank first published years`);

      let afterBookId = 0;
      for (;;) {
        const batch = await this.repository.fillBatch(afterBookId, BATCH_SIZE);
        filled += batch.filled;
        if (batch.lastBookId === null) break;
        afterBookId = batch.lastBookId;
      }
      await this.appSettings.setValue(FIRST_PUBLISHED_FILLED_KEY, new Date().toISOString());
      if (filled > 0) this.bookChanges.notify({ everyone: true });

      const weights = await this.metadataScore.getWeights();
      const rescored = filled > 0 && isMetadataScoreFieldScoring(weights.originalPublishedYear);
      if (rescored) this.metadataScore.requestRecalculation(MetadataRecalculationTrigger.RULES_UPDATE);
      this.logger.log(
        `[${EVENT}] [end] durationMs=${Date.now() - startedAt} filled=${filled} rescored=${rescored} - blank first published years filled`,
      );
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(
        `[${EVENT}] [fail] durationMs=${Date.now() - startedAt} filled=${filled} errorClass=${err.constructor.name} error="${sanitizeLogValue(err.message)}" - filling first published years failed`,
      );
    }
  }
}
