import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Permission, type BulkSetExplicitResult, type ExplicitListCheckResult } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BulkSetExplicitDto } from './dto/bulk-set-explicit.dto';
import { ExplicitListCheckDto } from './dto/explicit-list-check.dto';
import { ExplicitContentService } from './explicit-content.service';

/** Fork. Marking many books explicit at once: from a library selection, or from a list of book ids. */
@Controller('explicit-content')
export class ExplicitContentBulkController {
  constructor(private readonly service: ExplicitContentService) {}

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.LibraryEditMetadata)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot perform bulk edits')
  setMany(@Body() dto: BulkSetExplicitDto, @CurrentUser() user: RequestUser): Promise<BulkSetExplicitResult> {
    const { explicit, ...selection } = dto;
    return this.service.setMany(selection, explicit, user);
  }

  @Post('list-check')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.LibraryEditMetadata)
  checkList(@Body() dto: ExplicitListCheckDto, @CurrentUser() user: RequestUser): Promise<ExplicitListCheckResult> {
    return this.service.checkList(dto.bookIds, user);
  }
}
