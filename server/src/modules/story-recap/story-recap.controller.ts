import { Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Permission, type SeriesRecapResponse, type SeriesStorySoFar, type StoryGuideWebContent, type StoryRecap } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { StoryRecapService } from './story-recap.service';

/** Writing a recap calls the AI model; a few in a row is plenty. */
const WRITE_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/** Fork. "Previously in this series" and story guides in the web app. */
@Controller('books/:bookId')
export class StoryRecapController {
  constructor(private readonly service: StoryRecapService) {}

  /** The earlier books of each series this book is in, with their recaps. */
  @Get('series-recap')
  seriesRecap(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<SeriesRecapResponse> {
    return this.service.seriesRecap(bookId, user);
  }

  /** Writes, or writes again, the recap of this book from its story guide. */
  @Post('story-recap')
  @HttpCode(HttpStatus.OK)
  @Throttle(WRITE_THROTTLE)
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  @UseGuards(AiAllowanceGuard)
  writeRecap(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<StoryRecap> {
    return this.service.writeRecap(bookId, user);
  }

  /** Writes, or writes again, one recap of all the earlier books of a series from their book recaps. */
  @Post('series/:seriesId/story-so-far')
  @HttpCode(HttpStatus.OK)
  @Throttle(WRITE_THROTTLE)
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  @UseGuards(AiAllowanceGuard)
  writeStorySoFar(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Param('seriesId', ParseIntPipe) seriesId: number,
    @CurrentUser() user: RequestUser,
  ): Promise<SeriesStorySoFar> {
    return this.service.writeStorySoFar(bookId, seriesId, user);
  }

  /** The book's story guide, from its own ebook or a linked edition's. */
  @Get('story-guide/content')
  webContent(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<StoryGuideWebContent> {
    return this.service.webContent(bookId, user);
  }
}
