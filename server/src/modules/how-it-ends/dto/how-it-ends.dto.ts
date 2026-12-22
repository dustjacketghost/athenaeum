import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

import type { HowItEndsRequest } from '@bookorbit/types';

export class HowItEndsDto implements HowItEndsRequest {
  @IsOptional()
  @IsInt()
  @Min(0)
  from?: number;
}

export class HowItEndsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  from?: number;
}
