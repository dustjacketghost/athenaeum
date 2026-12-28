import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import type { SeriesDropResult, SeriesDropUndoResult } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SeriesDropService } from './series-drop.service';

/** Fork. Gives up on the rest of a series after one of its books was abandoned. */
@Controller('books/:bookId/series-drop')
export class SeriesDropController {
  constructor(private readonly service: SeriesDropService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  drop(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<SeriesDropResult> {
    return this.service.drop(bookId, user);
  }

  @Delete()
  undo(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<SeriesDropUndoResult> {
    return this.service.undo(bookId, user);
  }
}
