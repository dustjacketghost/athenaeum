import { Permission } from '@bookorbit/types';
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import { LinkStorygraphBookDto, UpdateStorygraphRatingsSettingsDto } from './dto';
import { StorygraphRatingsService } from './storygraph-ratings.service';

/** Fork: StoryGraph average ratings, read through the person's StoryGraph sign-in. */
@Controller('storygraph/ratings')
@RequirePermission(Permission.StorygraphSync)
export class StorygraphRatingsController {
  constructor(
    private readonly ratings: StorygraphRatingsService,
    private readonly bookService: BookService,
  ) {}

  @Get()
  status(@CurrentUser() user: RequestUser) {
    return this.ratings.status(user.id);
  }

  @Patch('settings')
  updateSettings(@CurrentUser() user: RequestUser, @Body() dto: UpdateStorygraphRatingsSettingsDto) {
    return this.ratings.setEnabled(user.id, dto.enabled);
  }

  @Post('run')
  start(@CurrentUser() user: RequestUser) {
    return this.ratings.start(user);
  }

  @Delete('run')
  cancel(@CurrentUser() user: RequestUser) {
    return this.ratings.cancel(user.id);
  }

  @Get('books/:bookId')
  async bookRating(@CurrentUser() user: RequestUser, @Param('bookId', ParseIntPipe) bookId: number) {
    await this.bookService.verifyBookAccess(bookId, user);
    return this.ratings.bookRating(user.id, bookId);
  }

  @Post('books/:bookId/refresh')
  async refreshBook(@CurrentUser() user: RequestUser, @Param('bookId', ParseIntPipe) bookId: number) {
    await this.bookService.verifyBookAccess(bookId, user);
    return this.ratings.refreshBook(user, bookId);
  }

  @Patch('books/:bookId/link')
  async linkBook(@CurrentUser() user: RequestUser, @Param('bookId', ParseIntPipe) bookId: number, @Body() dto: LinkStorygraphBookDto) {
    await this.bookService.verifyBookAccess(bookId, user);
    return this.ratings.linkBook(user, bookId, dto.input);
  }
}
