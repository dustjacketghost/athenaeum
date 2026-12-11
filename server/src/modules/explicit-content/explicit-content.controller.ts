import { Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { Permission, type BookExplicitInfo } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SetBookExplicitDto } from './dto/set-book-explicit.dto';
import { ExplicitContentService } from './explicit-content.service';

/** Fork. Whether a book has explicit sexual content. */
@Controller('books/:bookId/explicit')
export class ExplicitContentController {
  constructor(private readonly service: ExplicitContentService) {}

  @Get()
  info(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<BookExplicitInfo> {
    return this.service.info(bookId, user);
  }

  @Put()
  @RequirePermission(Permission.LibraryEditMetadata)
  set(@Param('bookId', ParseIntPipe) bookId: number, @Body() dto: SetBookExplicitDto, @CurrentUser() user: RequestUser): Promise<BookExplicitInfo> {
    return this.service.set(bookId, dto.explicit, user);
  }
}
