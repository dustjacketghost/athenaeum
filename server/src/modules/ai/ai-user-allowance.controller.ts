import { Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { Permission, type UserAiAllowance } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiUserAllowanceService } from './ai-user-allowance.service';
import { UpdateUserAiAllowanceDto } from './dto/ai-user-allowance.dto';

/** Fork. One person's monthly AI limit, set on their user page. */
@Controller('users/:userId/ai-allowance')
@RequirePermission(Permission.ManageUsers)
export class AiUserAllowanceController {
  constructor(private readonly allowances: AiUserAllowanceService) {}

  @Get()
  get(@Param('userId', ParseIntPipe) userId: number): Promise<UserAiAllowance> {
    return this.allowances.state(userId);
  }

  @Put()
  update(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: UpdateUserAiAllowanceDto,
    @CurrentUser() actor: RequestUser,
  ): Promise<UserAiAllowance> {
    return this.allowances.setLimit(actor, userId, dto.monthlyLimit);
  }
}
