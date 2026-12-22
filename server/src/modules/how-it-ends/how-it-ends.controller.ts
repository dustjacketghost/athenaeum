import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Permission, type HowItEndsEstimate, type HowItEndsStatus } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { HowItEndsDto, HowItEndsQueryDto } from './dto/how-it-ends.dto';
import { HowItEndsService } from './how-it-ends.service';

/** Each one reads the rest of a book with the AI model; a few starts a minute is plenty. */
const WRITE_THROTTLE = { default: { limit: 6, ttl: 60_000 } };

/** Fork. What happens in the rest of a book the reader gave up on, for the fork's app. */
@Controller('books/:bookId/how-it-ends')
export class HowItEndsController {
  constructor(private readonly service: HowItEndsService) {}

  /** The caller's own summary, or how far a running one has got. */
  @Get()
  status(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<HowItEndsStatus> {
    return this.service.status(bookId, user);
  }

  /** What writing one would cost, before the caller decides. */
  @Get('estimate')
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  estimate(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query() query: HowItEndsQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<HowItEndsEstimate> {
    return this.service.estimate(bookId, query.from, user);
  }

  /** Starts writing one in the background; poll the status for the result. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(WRITE_THROTTLE)
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  @UseGuards(AiAllowanceGuard)
  write(@Param('bookId', ParseIntPipe) bookId: number, @Body() dto: HowItEndsDto, @CurrentUser() user: RequestUser): Promise<HowItEndsStatus> {
    return this.service.write(bookId, dto.from, user);
  }
}
