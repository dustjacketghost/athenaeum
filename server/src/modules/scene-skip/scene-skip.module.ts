import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { AppSettingsModule } from '../app-settings/app-settings.module';
import { BookModule } from '../book/book.module';
import { ExplicitContentModule } from '../explicit-content/explicit-content.module';
import { PositionConverterModule } from '../position-converter/position-converter.module';
import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { SceneSkipAdminController } from './scene-skip-admin.controller';
import { SceneSkipAdminService } from './scene-skip-admin.service';
import { SceneSkipBulkController } from './scene-skip-bulk.controller';
import { SceneSkipQueueService } from './scene-skip-queue.service';
import { SceneSkipRuleService } from './scene-skip-rule.service';
import { SceneSkipController } from './scene-skip.controller';
import { SceneSkipRepository } from './scene-skip.repository';
import { SceneSkipService } from './scene-skip.service';

/** Fork. Finds the scenes to skip in a book's audiobook. */
@Module({
  imports: [AiModule, AppSettingsModule, BookModule, ExplicitContentModule, PositionConverterModule, StoryGuidesModule],
  controllers: [SceneSkipController, SceneSkipBulkController, SceneSkipAdminController],
  providers: [SceneSkipRepository, SceneSkipService, SceneSkipRuleService, SceneSkipQueueService, SceneSkipAdminService],
})
export class SceneSkipModule {}
