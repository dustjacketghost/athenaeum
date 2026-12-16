import type { SetBookChaptersProtectionRequest } from '@bookorbit/types';
import { IsBoolean } from 'class-validator';

export class SetBookChaptersProtectionDto implements SetBookChaptersProtectionRequest {
  @IsBoolean()
  locked!: boolean;
}
