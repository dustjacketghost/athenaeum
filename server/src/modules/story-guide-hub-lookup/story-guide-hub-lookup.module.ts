import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { StoryGuideHubLookupController } from './story-guide-hub-lookup.controller';
import { StoryGuideHubLookupRepository } from './story-guide-hub-lookup.repository';
import { StoryGuideHubLookupService } from './story-guide-hub-lookup.service';

/** Fork. Finds a guide already published on BookOrbit Guides before one is built. */
@Module({
  imports: [BookModule],
  controllers: [StoryGuideHubLookupController],
  providers: [StoryGuideHubLookupRepository, StoryGuideHubLookupService],
})
export class StoryGuideHubLookupModule {}
