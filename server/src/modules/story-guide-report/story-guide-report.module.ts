import { Module } from '@nestjs/common';

import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { StoryGuideReportController } from './story-guide-report.controller';
import { StoryGuideReportRepository } from './story-guide-report.repository';
import { StoryGuideReportService } from './story-guide-report.service';

/** Fork. After a story guide is built: which models did the work and what each one cost. */
@Module({
  imports: [StoryGuidesModule],
  controllers: [StoryGuideReportController],
  providers: [StoryGuideReportRepository, StoryGuideReportService],
})
export class StoryGuideReportModule {}
