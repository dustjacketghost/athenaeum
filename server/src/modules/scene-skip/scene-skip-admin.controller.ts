import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Query } from '@nestjs/common';
import { Permission, type SceneSkipList, type SceneSkipQueueStatus, type SceneSkipRule, type SceneSkipSummary } from '@bookorbit/types';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SceneSkipListQueryDto, SceneSkipRuleDto } from './dto/scene-skip.dto';
import { SceneSkipAdminService } from './scene-skip-admin.service';
import { SceneSkipQueueService } from './scene-skip-queue.service';
import { SceneSkipRuleService } from './scene-skip-rule.service';

/** Fork. Scene skip in the Jobs area: every scan and its cost, the scan rule, and the scan queue. */
@Controller('admin/ai/features/scene-skip')
@RequirePermission(Permission.ManageAppSettings)
@InteractiveOnly()
export class SceneSkipAdminController {
  constructor(
    private readonly admin: SceneSkipAdminService,
    private readonly rule: SceneSkipRuleService,
    private readonly queue: SceneSkipQueueService,
  ) {}

  @Get()
  summary(): Promise<SceneSkipSummary> {
    return this.admin.summary();
  }

  @Get('scans')
  scans(@Query() query: SceneSkipListQueryDto): Promise<SceneSkipList> {
    return this.admin.list({
      search: query.q?.trim() || null,
      sort: query.sort ?? 'scanned',
      direction: query.direction ?? 'desc',
      offset: query.offset ?? 0,
      limit: query.limit ?? 50,
    });
  }

  @Get('rule')
  getRule(): Promise<SceneSkipRule> {
    return this.rule.get();
  }

  @Put('rule')
  saveRule(@Body() dto: SceneSkipRuleDto): Promise<SceneSkipRule> {
    return this.rule.save(dto);
  }

  @Get('queue')
  queueStatus(): Promise<SceneSkipQueueStatus> {
    return this.queue.status();
  }

  @Post('queue/resume')
  @HttpCode(HttpStatus.OK)
  resume(): Promise<SceneSkipQueueStatus> {
    return this.queue.resume();
  }

  @Post('queue/clear')
  @HttpCode(HttpStatus.OK)
  clear(@CurrentUser() user: RequestUser): Promise<SceneSkipQueueStatus> {
    return this.queue.clear(user);
  }
}
