import { STORYGRAPH_LINK_VIEWS, type ConfirmStorygraphLinkPayload, type StorygraphLinkView } from '@bookorbit/types';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListStorygraphLinksDto {
  @IsIn(STORYGRAPH_LINK_VIEWS)
  view!: StorygraphLinkView;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number;
}

export class ConfirmStorygraphLinkDto implements ConfirmStorygraphLinkPayload {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  storygraphBookId!: string;
}
