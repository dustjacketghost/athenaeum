import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Permission, type BulkSetExplicitResult } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BulkSetExplicitDto } from './dto/bulk-set-explicit.dto';
import { ExplicitContentService } from './explicit-content.service';

/** Fork. Marking many selected books explicit, or not explicit, at once. */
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
}
