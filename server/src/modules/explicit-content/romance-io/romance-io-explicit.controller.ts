import { Body, Controller, Get, Put } from '@nestjs/common';
import { Permission, type RomanceIoExplicitStatus } from '@bookorbit/types';

import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../../common/types/request-user';
import { SetRomanceIoLevelDto } from '../dto/set-romance-io-level.dto';
import { RomanceIoExplicitService } from './romance-io-explicit.service';

/** Fork. The spice level Romance.io marks books explicit from, for the whole server. */
@Controller('explicit-content/romance-io')
@RequirePermission(Permission.ManageMetadataConfig)
export class RomanceIoExplicitController {
  constructor(private readonly service: RomanceIoExplicitService) {}

  @Get()
  status(): Promise<RomanceIoExplicitStatus> {
    return this.service.status();
  }

  @Put()
  setLevel(@Body() dto: SetRomanceIoLevelDto, @CurrentUser() user: RequestUser): Promise<RomanceIoExplicitStatus> {
    return this.service.setLevel(dto.fromLevel, user.id);
  }
}
