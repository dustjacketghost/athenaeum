import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Room for a long series recap; anything longer is not something the app reads aloud. */
export const SPEAK_MAX_CHARS = 12_000;

export class SpeakDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SPEAK_MAX_CHARS)
  text!: string;
}
