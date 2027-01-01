import {
  ROMANCE_IO_LINK_VIEWS,
  ROMANCE_IO_LINKS_MAX_SELECTION,
  type IgnoreRomanceIoBooksRequest,
  type LinkRomanceIoBookRequest,
  type RomanceIoLinksFilter,
  type RomanceIoLinkView,
} from '@bookorbit/types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const MAX_ID = 2_147_483_647;

export class RomanceIoLinksFilterDto implements RomanceIoLinksFilter {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  ageGroupId?: number;
}

export class ListRomanceIoLinksDto extends RomanceIoLinksFilterDto {
  @IsIn(ROMANCE_IO_LINK_VIEWS)
  view!: RomanceIoLinkView;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number;
}

export class SearchRomanceIoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  author?: string;
}

export class LinkRomanceIoBookDto implements LinkRomanceIoBookRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  romanceIo!: string;
}

export class IgnoreRomanceIoBooksDto implements IgnoreRomanceIoBooksRequest {
  @IsBoolean()
  ignored!: boolean;

  @ValidateIf((dto: IgnoreRomanceIoBooksDto) => dto.filter == null || dto.bookIds != null)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(ROMANCE_IO_LINKS_MAX_SELECTION)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  bookIds?: number[];

  @ValidateIf((dto: IgnoreRomanceIoBooksDto) => dto.bookIds == null || dto.filter != null)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RomanceIoLinksFilterDto)
  filter?: RomanceIoLinksFilterDto;
}
