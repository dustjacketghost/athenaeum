import { Permission } from '@bookorbit/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import { ConfirmStorygraphLinkDto, ListStorygraphLinksDto } from './dto';
import { StorygraphLinksService } from './storygraph-links.service';

/** Fork: every StoryGraph link of the person's library, page by page. */
@Controller('storygraph/links')
@RequirePermission(Permission.StorygraphSync)
export class StorygraphLinksController {
  constructor(
    private readonly links: StorygraphLinksService,
    private readonly bookService: BookService,
  ) {}

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: ListStorygraphLinksDto) {
    return this.links.list(user, query);
  }

  @Post(':bookId/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirm(@CurrentUser() user: RequestUser, @Param('bookId', ParseIntPipe) bookId: number, @Body() dto: ConfirmStorygraphLinkDto) {
    await this.bookService.verifyBookAccess(bookId, user);
    await this.links.confirm(user.id, bookId, dto.storygraphBookId);
  }
}
