import { IsBoolean } from 'class-validator';

import type { SetBookExplicitRequest } from '@bookorbit/types';

export class SetBookExplicitDto implements SetBookExplicitRequest {
  @IsBoolean()
  explicit: boolean;
}
