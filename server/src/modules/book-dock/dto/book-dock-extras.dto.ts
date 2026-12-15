import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, Max, Min, ValidateBy, ValidateNested } from 'class-validator';
import { BOOK_METADATA_LOCK_FIELDS, type BookMetadataLockField, type CustomMetadataPrimitiveValue } from '@bookorbit/types';

const CUSTOM_VALUE_MAX_LENGTH = 5000;

function isCustomPrimitive(value: unknown): boolean {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.length <= CUSTOM_VALUE_MAX_LENGTH;
}

class BookDockCustomValueDto {
  @IsInt() @Min(1) fieldId!: number;
  @ValidateBy({
    name: 'isCustomPrimitive',
    validator: { validate: isCustomPrimitive, defaultMessage: () => 'value must be text, a number, true/false or null' },
  })
  value!: CustomMetadataPrimitiveValue;
}

/** Fork: what the Book Dock keeps for a book beyond its metadata, applied when the book is filed. */
export class BookDockExtrasFieldsDto {
  @IsOptional() @IsBoolean() explicit?: boolean | null;
  @IsOptional() @IsInt() @Min(1) ageGroupId?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number | null;
  /** Accepted so a saved file can be sent back whole; the server always sets it itself. */
  @IsOptional() @IsInt() @Min(1) ratingUserId?: number | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BookDockCustomValueDto)
  customMetadata?: BookDockCustomValueDto[] | null;
  @IsOptional() @IsArray() @IsIn(BOOK_METADATA_LOCK_FIELDS, { each: true }) lockedFields?: BookMetadataLockField[] | null;
  @IsOptional() @IsBoolean() coverUploaded?: boolean;
}
