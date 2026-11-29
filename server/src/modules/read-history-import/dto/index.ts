import { ArrayMaxSize, ArrayUnique, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { STORYGRAPH_IMPORT_MAX_CSV_BYTES, type AudiobookshelfHistoryImportPayload, type StorygraphHistoryImportPayload } from '@bookorbit/types';

const MAX_SELECTED_KEYS = 50_000;

export class StorygraphHistoryImportDto implements StorygraphHistoryImportPayload {
  @IsString()
  @IsNotEmpty()
  @MaxLength(STORYGRAPH_IMPORT_MAX_CSV_BYTES)
  csv!: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_SELECTED_KEYS)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  selectedKeys?: string[];
}

export class AudiobookshelfHistoryImportDto implements AudiobookshelfHistoryImportPayload {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  serverUrl!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  apiKey!: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_SELECTED_KEYS)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  selectedKeys?: string[];
}
