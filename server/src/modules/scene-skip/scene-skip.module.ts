import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { BookModule } from '../book/book.module';
import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { SceneSkipController } from './scene-skip.controller';
import { SceneSkipRepository } from './scene-skip.repository';
import { SceneSkipService } from './scene-skip.service';

/** Fork. Finds the scenes to skip in a book's audiobook. */
@Module({
  imports: [AiModule, BookModule, StoryGuidesModule],
  controllers: [SceneSkipController],
  providers: [SceneSkipRepository, SceneSkipService],
})
export class SceneSkipModule {}
