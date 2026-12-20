import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Permission, type SceneSkipBulkEstimate, type SceneSkipBulkResult } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { SceneSkipBulkDto } from './dto/scene-skip.dto';
import { SceneSkipQueueService } from './scene-skip-queue.service';

const BULK_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/** Fork. Scene scans of many selected books: what they would cost, and queueing them. */
@Controller('scene-skip/bulk')
@RequirePermission(Permission.SceneSkipAccess)
export class SceneSkipBulkController {
  constructor(private readonly queue: SceneSkipQueueService) {}

  @Post('estimate')
  @HttpCode(HttpStatus.OK)
  @Throttle(BULK_THROTTLE)
  estimate(@Body() dto: SceneSkipBulkDto, @CurrentUser() user: RequestUser): Promise<SceneSkipBulkEstimate> {
    return this.queue.estimate(dto, dto.onlyMatching, user);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(BULK_THROTTLE)
  @UseGuards(AiAllowanceGuard)
  enqueue(@Body() dto: SceneSkipBulkDto, @CurrentUser() user: RequestUser): Promise<SceneSkipBulkResult> {
    return this.queue.enqueue(dto, dto.onlyMatching, user);
  }
}
