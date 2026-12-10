import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { BookModule } from '../book/book.module';
import { SeriesModule } from '../series/series.module';
import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { StoryRecapController } from './story-recap.controller';
import { StoryRecapRepository } from './story-recap.repository';
import { StoryRecapService } from './story-recap.service';

/** Fork. "Previously in this series" recaps and the web app's story guide view. */
@Module({
  imports: [AiModule, BookModule, SeriesModule, StoryGuidesModule],
  controllers: [StoryRecapController],
  providers: [StoryRecapRepository, StoryRecapService],
  exports: [StoryRecapService],
})
export class StoryRecapModule {}
