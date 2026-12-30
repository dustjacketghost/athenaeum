import { Module } from '@nestjs/common';

import { AppSettingsModule } from '../app-settings/app-settings.module';
import { MetadataScoreModule } from '../metadata-score/metadata-score.module';
import { FirstPublishedBackfillService } from './first-published-backfill.service';
import { FirstPublishedRepository } from './first-published.repository';

@Module({
  imports: [AppSettingsModule, MetadataScoreModule],
  providers: [FirstPublishedBackfillService, FirstPublishedRepository],
})
export class FirstPublishedModule {}
