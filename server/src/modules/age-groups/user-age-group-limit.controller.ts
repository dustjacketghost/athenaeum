import { Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { Permission, type UserAgeGroupLimit } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AgeGroupsService } from './age-groups.service';
import { UpdateUserAgeGroupLimitDto } from './dto/age-group.dto';

/** Fork. Which age groups one person may see, set on their user page. */
@Controller('users/:userId/age-group-limit')
@RequirePermission(Permission.ManageUsers)
export class UserAgeGroupLimitController {
  constructor(private readonly service: AgeGroupsService) {}

  @Get()
  get(@Param('userId', ParseIntPipe) userId: number): Promise<UserAgeGroupLimit> {
    return this.service.limitFor(userId);
  }

  @Put()
  update(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: UpdateUserAgeGroupLimitDto,
    @CurrentUser() actor: RequestUser,
  ): Promise<UserAgeGroupLimit> {
    return this.service.setLimit(actor, userId, dto.hiddenAgeGroupIds, dto.hideUnassigned);
  }
}
