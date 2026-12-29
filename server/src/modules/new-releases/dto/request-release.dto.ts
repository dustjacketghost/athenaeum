import { NEW_RELEASE_REQUEST_FORMATS, type NewReleaseRequestFormat } from '@bookorbit/types';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional } from 'class-validator';

export class RequestReleaseDto {
  /** Left out for the server's default formats. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsIn(NEW_RELEASE_REQUEST_FORMATS, { each: true })
  formats?: NewReleaseRequestFormat[];
}
