import { IsIn } from 'class-validator';
import { ROMANCE_IO_EXPLICIT_LEVELS, type RomanceIoExplicitLevel, type SetRomanceIoExplicitLevelRequest } from '@bookorbit/types';

export class SetRomanceIoLevelDto implements SetRomanceIoExplicitLevelRequest {
  @IsIn(ROMANCE_IO_EXPLICIT_LEVELS)
  fromLevel!: RomanceIoExplicitLevel;
}
