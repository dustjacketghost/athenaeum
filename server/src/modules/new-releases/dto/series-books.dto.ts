import { SERIES_SITE_IDS_LIMIT } from '@bookorbit/types';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { SERIES_BOOKS_LIMIT } from '../series-books';

/** A query string carries a list as one comma-separated value; a request body carries it as a list. */
function toIdList({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export class SeriesBooksQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  author?: string;

  /** Hardcover ids of the book just requested, to find its series there by id. */
  @IsOptional()
  @Transform(toIdList)
  @IsArray()
  @ArrayMaxSize(SERIES_SITE_IDS_LIMIT)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  hardcoverIds?: string[];

  @IsOptional()
  @Transform(toIdList)
  @IsArray()
  @ArrayMaxSize(SERIES_SITE_IDS_LIMIT)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  audibleAsins?: string[];
}

export class RequestSeriesBooksDto extends SeriesBooksQueryDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SERIES_BOOKS_LIMIT)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(600, { each: true })
  keys!: string[];
}
