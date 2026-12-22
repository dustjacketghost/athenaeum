import { IsBoolean } from 'class-validator';

export class UpdateStorygraphRatingsSettingsDto {
  @IsBoolean()
  enabled!: boolean;
}
