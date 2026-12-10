import { IsNumber, Max, Min, ValidateIf } from 'class-validator';
import { AI_ALLOWANCE_MAX_DOLLARS, type UpdateUserAiAllowanceRequest } from '@bookorbit/types';

export class UpdateUserAiAllowanceDto implements UpdateUserAiAllowanceRequest {
  @ValidateIf((dto: UpdateUserAiAllowanceDto) => dto.monthlyLimit !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(AI_ALLOWANCE_MAX_DOLLARS)
  monthlyLimit!: number | null;
}
