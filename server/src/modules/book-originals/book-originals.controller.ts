import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Permission, type BookOriginalsResponse } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BookOriginalsService } from './book-originals.service';

/** Fork. What a book's files were like before they were filed. */
@Controller('books/:bookId/originals')
export class BookOriginalsController {
  constructor(private readonly service: BookOriginalsService) {}

  @Get()
  @RequirePermission(Permission.LibraryEditMetadata)
  list(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<BookOriginalsResponse> {
    return this.service.list(bookId, user);
  }
}
