import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import {
  SCENE_SKIP_LIST_MAX_LIMIT,
  SCENE_SKIP_LIST_SORTS,
  type SceneSkipListSort,
  type SceneSkipRuleRequest,
  type SceneSkipScanRequest,
} from '@bookorbit/types';

import { BulkSelectionDto } from '../../../common/dto/bulk-selection.dto';

export class SceneSkipScanDto implements SceneSkipScanRequest {
  @IsOptional()
  @IsInt()
  @Min(1)
  fileId?: number;

  @IsOptional()
  @IsBoolean()
  again?: boolean;

  @IsOptional()
  @IsBoolean()
  anyway?: boolean;
}

export class SceneSkipFileQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fileId?: number;
}

export class SceneSkipBulkDto extends BulkSelectionDto {
  @IsBoolean()
  onlyMatching!: boolean;
}

export class SceneSkipRuleDto implements SceneSkipRuleRequest {
  @IsBoolean()
  limited!: boolean;

  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ageGroupIds!: number[];

  @IsBoolean()
  includeNoAgeGroup!: boolean;

  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  words!: string[];
}

export class SceneSkipListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsIn(SCENE_SKIP_LIST_SORTS)
  sort?: SceneSkipListSort;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction?: 'asc' | 'desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SCENE_SKIP_LIST_MAX_LIMIT)
  limit?: number;
}
