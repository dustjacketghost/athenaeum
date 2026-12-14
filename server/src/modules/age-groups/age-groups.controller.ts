import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  Permission,
  type AgeGroup,
  type AgeGroupFromGenresPreview,
  type AgeGroupFromGenresResult,
  type BulkSetAgeGroupResult,
} from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AgeGroupsService } from './age-groups.service';
import { AgeGroupFromGenresDto, BulkSetAgeGroupDto, CreateAgeGroupDto, ReorderAgeGroupsDto, UpdateAgeGroupDto } from './dto/age-group.dto';

/** Fork. The list of age groups, setting many books' age group at once, and moving genres into age groups. */
@Controller('age-groups')
export class AgeGroupsController {
  constructor(private readonly service: AgeGroupsService) {}

  @Get()
  list(@Query('counts') counts: string | undefined, @CurrentUser() user: RequestUser): Promise<AgeGroup[]> {
    const mayCount = user.isSuperuser || user.permissions.includes(Permission.ManageMetadataConfig);
    return this.service.list(counts === 'true' && mayCount);
  }

  @Post()
  @RequirePermission(Permission.ManageMetadataConfig)
  create(@Body() dto: CreateAgeGroupDto): Promise<AgeGroup> {
    return this.service.create(dto.name, dto.ages ?? null, dto.icon ?? null);
  }

  @Put('order')
  @RequirePermission(Permission.ManageMetadataConfig)
  reorder(@Body() dto: ReorderAgeGroupsDto): Promise<AgeGroup[]> {
    return this.service.reorder(dto.ids);
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.LibraryEditMetadata)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot perform bulk edits')
  setMany(@Body() dto: BulkSetAgeGroupDto, @CurrentUser() user: RequestUser): Promise<BulkSetAgeGroupResult> {
    const { ageGroupId, ...selection } = dto;
    return this.service.setMany(selection, ageGroupId, user);
  }

  @Get('from-genres')
  @RequirePermission(Permission.ManageMetadataConfig)
  previewFromGenres(@CurrentUser() user: RequestUser): Promise<AgeGroupFromGenresPreview> {
    return this.service.previewFromGenres(user);
  }

  @Post('from-genres')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.ManageMetadataConfig)
  moveFromGenres(@Body() dto: AgeGroupFromGenresDto, @CurrentUser() user: RequestUser): Promise<AgeGroupFromGenresResult> {
    return this.service.moveFromGenres(dto.removeGenres, user);
  }

  @Patch(':id')
  @RequirePermission(Permission.ManageMetadataConfig)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAgeGroupDto): Promise<AgeGroup> {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(Permission.ManageMetadataConfig)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }
}
