import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { BookModule } from '../book/book.module';
import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { HowItEndsController } from './how-it-ends.controller';
import { HowItEndsRepository } from './how-it-ends.repository';
import { HowItEndsService } from './how-it-ends.service';

/** Fork. "How does it end?" for books their reader gave up on. */
@Module({
  imports: [AiModule, BookModule, StoryGuidesModule],
  controllers: [HowItEndsController],
  providers: [HowItEndsRepository, HowItEndsService],
})
export class HowItEndsModule {}
