import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class SetRecapVoiceDto {
  @IsString()
  @Matches(/^[1-9]\d{0,9}$/)
  providerId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  voiceId!: string;
}
