import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsInt, Min } from 'class-validator';

import { EXPLICIT_LIST_MAX_IDS, type ExplicitListCheckRequest } from '@bookorbit/types';

export class ExplicitListCheckDto implements ExplicitListCheckRequest {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(EXPLICIT_LIST_MAX_IDS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  bookIds!: number[];
}
