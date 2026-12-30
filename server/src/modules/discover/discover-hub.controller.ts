import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  NEW_RELEASE_REQUEST_FORMATS,
  Permission,
  type DiscoverRequestIdsPayload,
  type DiscoverRequestPayload,
  type DiscoverRestoreHiddenPayload,
  type NewReleaseRequestFormat,
} from '@bookorbit/types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireAnyPermission } from '../../common/decorators/require-any-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { DiscoverHubService } from './discover-hub.service';
import { DiscoveryWorkDto } from './discover.controller';

export class DiscoverRequestDto implements DiscoverRequestPayload {
  @IsDefined()
  @ValidateNested()
  @Type(() => DiscoveryWorkDto)
  work!: DiscoveryWorkDto;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsIn(NEW_RELEASE_REQUEST_FORMATS, { each: true })
  formats?: NewReleaseRequestFormat[];

  @IsOptional()
  @IsInt()
  @Min(1)
  libraryId?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  releaseDate?: string;
}

export class DiscoverRequestIdsDto implements DiscoverRequestIdsPayload {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  @Min(1, { each: true })
  requestIds!: number[];
}

export class RestoreHiddenDto implements DiscoverRestoreHiddenPayload {
  @Matches(/^(work:[a-f0-9]{64}|release:\d{1,9})$/)
  key!: string;
}

class HubPage {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  offset?: number;
}

/** Fork: what Discover's settings list, and one-click requests from its For you shelf. */
@Controller('discover-hub')
@RequirePermission(Permission.BookRequestAccess)
export class DiscoverHubController {
  constructor(private readonly hub: DiscoverHubService) {}

  @Get('requests')
  requested(@CurrentUser() user: RequestUser, @Query() { offset }: HubPage) {
    return this.hub.requested(user, offset);
  }

  @Post('requests')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.DiscoverExternal, Permission.BookRequestAccess)
  request(@CurrentUser() user: RequestUser, @Body() dto: DiscoverRequestDto) {
    return this.hub.request(user, dto);
  }

  @Post('requests/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: RequestUser, @Body() dto: DiscoverRequestIdsDto) {
    return this.hub.cancel(user, dto.requestIds);
  }

  /** Requests filed with the request form on a card, which reach Book Requests by its own route. */
  @Post('requests/record')
  @HttpCode(HttpStatus.NO_CONTENT)
  record(@CurrentUser() user: RequestUser, @Body() dto: DiscoverRequestIdsDto) {
    return this.hub.record(user, dto.requestIds);
  }

  @Get('hidden')
  @RequireAnyPermission(Permission.DiscoverExternal, Permission.NewReleasesAccess)
  hidden(@CurrentUser() user: RequestUser, @Query() { offset }: HubPage) {
    return this.hub.hidden(user, offset);
  }

  @Post('hidden/restore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAnyPermission(Permission.DiscoverExternal, Permission.NewReleasesAccess)
  restoreHidden(@CurrentUser() user: RequestUser, @Body() dto: RestoreHiddenDto) {
    return this.hub.restoreHidden(user, dto.key);
  }

  @Delete('hidden')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAnyPermission(Permission.DiscoverExternal, Permission.NewReleasesAccess)
  clearHidden(@CurrentUser() user: RequestUser) {
    return this.hub.clearHidden(user);
  }
}
