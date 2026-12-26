import { Controller, Get, Query } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ListUnavailableBooksDto } from './dto/missing-resources.dto';
import { MissingResourcesService } from './missing-resources.service';

/** Fork: apart from the cleanup tool because everyone who gets the notification may look, not only those who may clean up. */
@Controller('maintenance/unavailable-books')
export class UnavailableBooksController {
  constructor(private readonly service: MissingResourcesService) {}

  @Get()
  list(@Query() dto: ListUnavailableBooksDto, @CurrentUser() user: RequestUser) {
    return this.service.listUnavailableBooks(user, dto.ids);
  }
}
