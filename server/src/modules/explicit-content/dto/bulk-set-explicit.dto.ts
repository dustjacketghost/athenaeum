import { IsBoolean } from 'class-validator';

import { BulkSelectionDto } from '../../../common/dto/bulk-selection.dto';

export class BulkSetExplicitDto extends BulkSelectionDto {
  @IsBoolean()
  explicit!: boolean;
}
