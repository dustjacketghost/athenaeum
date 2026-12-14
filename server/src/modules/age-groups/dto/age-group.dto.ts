import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

import { BulkSelectionDto } from '../../../common/dto/bulk-selection.dto';

/** An Iconify id such as `solar:backpack-linear`. */
const ICON_ID = /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/;

export class CreateAgeGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name!: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  ages?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  @Matches(ICON_ID)
  icon?: string | null;
}

export class UpdateAgeGroupDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  ages?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  @Matches(ICON_ID)
  icon?: string | null;
}

export class ReorderAgeGroupsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  ids!: number[];
}

export class SetBookAgeGroupDto {
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  ageGroupId!: number | null;
}

export class BulkSetAgeGroupDto extends BulkSelectionDto {
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  ageGroupId!: number | null;
}

export class AgeGroupFromGenresDto {
  @IsBoolean()
  removeGenres!: boolean;
}

export class UpdateUserAgeGroupLimitDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  hiddenAgeGroupIds!: number[];

  @IsBoolean()
  hideUnassigned!: boolean;
}
