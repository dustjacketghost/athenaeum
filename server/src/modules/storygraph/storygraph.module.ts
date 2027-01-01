import { Module } from '@nestjs/common';

import { AchievementModule } from '../achievement/achievement.module';
import { BookModule } from '../book/book.module';
import { LibraryModule } from '../library/library.module';
import { UserModule } from '../user/user.module';
import { StorygraphAccessService } from './storygraph-access.service';
import { StorygraphAutoSyncSchedulerService } from './storygraph-auto-sync-scheduler.service';
import { StorygraphBookMatchService } from './storygraph-book-match.service';
import { StorygraphClientService } from './storygraph-client.service';
import { StorygraphController } from './storygraph.controller';
import { StorygraphEventListener } from './storygraph-event-listener.service';
import { StorygraphLinkRetryService } from './storygraph-link-retry.service';
import { StorygraphLinksController } from './storygraph-links.controller';
import { StorygraphLinksRepository } from './storygraph-links.repository';
import { StorygraphLinksService } from './storygraph-links.service';
import { StorygraphPendingLinksService } from './storygraph-pending-links.service';
import { StorygraphQueueService } from './storygraph-queue.service';
import { StorygraphRatingsController } from './storygraph-ratings.controller';
import { StorygraphRatingsRepository } from './storygraph-ratings.repository';
import { StorygraphRatingsService } from './storygraph-ratings.service';
import { StorygraphRetryRepository } from './storygraph-retry.repository';
import { StorygraphRepository } from './storygraph.repository';
import { StorygraphSettingsService } from './storygraph-settings.service';
import { StorygraphSyncService } from './storygraph-sync.service';

@Module({
  imports: [AchievementModule, BookModule, LibraryModule, UserModule],
  controllers: [StorygraphController, StorygraphRatingsController, StorygraphLinksController],
  providers: [
    StorygraphQueueService,
    StorygraphClientService,
    StorygraphRepository,
    StorygraphSettingsService,
    StorygraphBookMatchService,
    StorygraphSyncService,
    StorygraphAutoSyncSchedulerService,
    StorygraphEventListener,
    StorygraphRatingsRepository,
    StorygraphRatingsService,
    StorygraphRetryRepository,
    StorygraphAccessService,
    StorygraphPendingLinksService,
    StorygraphLinkRetryService,
    StorygraphLinksRepository,
    StorygraphLinksService,
  ],
  exports: [StorygraphSyncService, StorygraphSettingsService],
})
export class StorygraphModule {}
