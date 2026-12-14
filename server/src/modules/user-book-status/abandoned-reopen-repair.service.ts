import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { ReadingAttemptRepository } from './reading-attempt.repository';
import { ReadingAttemptEventsService } from './reading-attempt-events.service';

const BATCH_SIZE = 100;

/**
 * Before abandoned books ignored stray saves, stopping playback after Abandoned reopened the book
 * as a new automatic read. This puts those books back to Abandoned. Repaired books stop matching,
 * so later starts find nothing to do.
 */
@Injectable()
export class AbandonedReopenRepairService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AbandonedReopenRepairService.name);

  constructor(
    private readonly repository: ReadingAttemptRepository,
    private readonly events: ReadingAttemptEventsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const event = 'reading_attempt.repair_abandoned_reopen';
    const startedAt = Date.now();
    let repaired = 0;
    const users = new Set<number>();
    this.logger.log(`[${event}] [start] batchSize=${BATCH_SIZE} - abandoned reopen repair started`);
    try {
      for (;;) {
        const rows = await this.repository.findReopenedAbandoned(BATCH_SIZE);
        if (rows.length === 0) break;
        let batchRepaired = 0;
        for (const row of rows) {
          const done = await this.repository.bookTransaction(row.userId, row.bookId, async (tx) => {
            const abandoned = await this.repository.undoReopen(tx, row.userId, row.bookId, row.attemptId, row.abandonedId);
            if (!abandoned) return false;
            await this.repository.project(tx, row.userId, row.bookId, {
              status: 'abandoned',
              source: 'manual',
              startedAt: abandoned.startedOn ? new Date(`${abandoned.startedOn}T00:00:00.000Z`) : null,
              finishedAt: null,
            });
            return true;
          });
          if (done) {
            batchRepaired++;
            users.add(row.userId);
          }
        }
        repaired += batchRepaired;
        if (rows.length < BATCH_SIZE || batchRepaired === 0) break;
      }
      for (const userId of users) this.events.notifyChanged(userId);
      this.logger.log(
        `[${event}] [end] durationMs=${Date.now() - startedAt} repaired=${repaired} users=${users.size} - abandoned reopen repair completed`,
      );
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(
        `[${event}] [fail] durationMs=${Date.now() - startedAt} repaired=${repaired} errorClass=${err.constructor.name} error="${sanitizeLogValue(err.message)}" - abandoned reopen repair failed`,
      );
    }
  }
}
