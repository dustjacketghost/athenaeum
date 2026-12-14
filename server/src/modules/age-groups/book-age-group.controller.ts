import { Body, Controller, Put, Param, ParseIntPipe } from '@nestjs/common';
import { Permission } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AgeGroupsService } from './age-groups.service';
import { SetBookAgeGroupDto } from './dto/age-group.dto';

/** Fork. One book's age group. Reading it comes with the book's details. */
@Controller('books/:bookId/age-group')
export class BookAgeGroupController {
  constructor(private readonly service: AgeGroupsService) {}

  @Put()
  @RequirePermission(Permission.LibraryEditMetadata)
  set(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Body() dto: SetBookAgeGroupDto,
    @CurrentUser() user: RequestUser,
  ): Promise<{ ageGroupId: number | null }> {
    return this.service.setForBook(bookId, dto.ageGroupId, user);
  }
}
