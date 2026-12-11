import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

import type { SceneSkipScanRequest } from '@bookorbit/types';

export class SceneSkipScanDto implements SceneSkipScanRequest {
  @IsOptional()
  @IsInt()
  @Min(1)
  fileId?: number;

  @IsOptional()
  @IsBoolean()
  again?: boolean;
}
