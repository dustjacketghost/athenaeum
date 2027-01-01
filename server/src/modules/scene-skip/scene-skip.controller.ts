import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Permission, type SceneSkipEstimate, type SceneSkipPassages, type SceneSkipStatus } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireAnyPermission } from '../../common/decorators/require-any-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { SceneSkipFileQueryDto, SceneSkipScanDto } from './dto/scene-skip.dto';
import { SceneSkipService } from './scene-skip.service';

/** A scan reads the whole book with the AI model; a few starts a minute is plenty. */
const SCAN_THROTTLE = { default: { limit: 6, ttl: 60_000 } };

/** Fork. The scenes to skip in a book's audiobook, found in its EPUB. */
@Controller('books/:bookId/scene-skip')
export class SceneSkipController {
  constructor(private readonly service: SceneSkipService) {}

  /** The kept scan of the book's EPUB, or how far a running one has got. */
  @Get()
  status(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query('fileId', new ParseIntPipe({ optional: true })) fileId: number | undefined,
    @CurrentUser() user: RequestUser,
  ): Promise<SceneSkipStatus> {
    return this.service.status(bookId, fileId, user);
  }

  /** Fork. The flagged passages, placed in the file, for the book page and for checking why the book was marked explicit. */
  @Get('passages')
  @RequireAnyPermission(Permission.LibraryEditMetadata, Permission.SceneSkipAccess)
  passages(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query('fileId', new ParseIntPipe({ optional: true })) fileId: number | undefined,
    @CurrentUser() user: RequestUser,
  ): Promise<SceneSkipPassages> {
    return this.service.passages(bookId, fileId, user);
  }

  /** Fork. What a scan of the book would cost, from its text and the Sensitive slot's model. */
  @Get('estimate')
  @RequirePermission(Permission.SceneSkipAccess)
  estimate(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query() query: SceneSkipFileQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SceneSkipEstimate> {
    return this.service.estimate(bookId, query.fileId, user);
  }

  /** Starts a scan in the background; poll the status for the result. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(SCAN_THROTTLE)
  @RequirePermission(Permission.SceneSkipAccess)
  @UseGuards(AiAllowanceGuard)
  scan(@Param('bookId', ParseIntPipe) bookId: number, @Body() dto: SceneSkipScanDto, @CurrentUser() user: RequestUser): Promise<SceneSkipStatus> {
    return this.service.scan(bookId, dto.fileId, dto.again === true, user, dto.anyway === true);
  }
}
