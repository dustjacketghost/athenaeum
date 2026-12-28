import {
  RELEASE_FOLLOW_KINDS,
  SERIES_SITE_IDS_LIMIT,
  type CreateReleaseFollowPayload,
  type ReleaseFollowKind,
  type UpdateReleaseFollowPayload,
} from '@bookorbit/types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateReleaseFollowDto implements CreateReleaseFollowPayload {
  @IsIn(RELEASE_FOLLOW_KINDS)
  kind!: ReleaseFollowKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  authorId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  seriesId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  author?: string;

  @IsOptional()
  @IsBoolean()
  autoRequest?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SERIES_SITE_IDS_LIMIT)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  hardcoverIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SERIES_SITE_IDS_LIMIT)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  audibleAsins?: string[];
}

export class UpdateReleaseFollowDto implements UpdateReleaseFollowPayload {
  @IsBoolean()
  autoRequest!: boolean;
}

export class FollowAllDto {
  @IsIn(RELEASE_FOLLOW_KINDS)
  kind!: ReleaseFollowKind;

  /** Fork: also follow names the user unfollowed before. */
  @IsOptional()
  @IsBoolean()
  includeUnfollowed?: boolean;
}

export class FindReleaseFollowQueryDto {
  @IsIn(RELEASE_FOLLOW_KINDS)
  kind!: ReleaseFollowKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;
}

export class ListReleaseFollowsQueryDto {
  @IsOptional()
  @IsIn(RELEASE_FOLLOW_KINDS)
  kind?: ReleaseFollowKind;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}
