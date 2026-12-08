import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { Permission, type StoryGuideBuildReportResponse } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { StoryGuideReportQueryDto } from './dto/story-guide-report.dto';
import { StoryGuideReportService } from './story-guide-report.service';

/** Fork. The models and costs behind a book's story guide, for those who see AI costs. */
@Controller('books/:bookId/story-guide')
export class StoryGuideReportController {
  constructor(private readonly service: StoryGuideReportService) {}

  @Get('build-report')
  @RequirePermission(Permission.ManageAppSettings)
  report(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query() query: StoryGuideReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StoryGuideBuildReportResponse> {
    return this.service.report(bookId, query.fileId, user);
  }
}
