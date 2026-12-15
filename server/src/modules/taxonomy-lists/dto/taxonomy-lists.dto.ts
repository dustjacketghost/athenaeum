import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MAX_TAXONOMY_GROUP_LENGTH,
  MAX_TAXONOMY_TRANSLATION_TARGETS,
  MAX_TAXONOMY_TRANSLATION_WORD_LENGTH,
  MAX_TAXONOMY_WORD_LENGTH,
  type TaxonomyListKind,
  type TaxonomyTranslationAction,
} from '@bookorbit/types';

const KINDS: TaxonomyListKind[] = ['genre', 'tag'];
const ACTIONS: TaxonomyTranslationAction[] = ['same', 'pick', 'drop'];
const DECISIONS = ['genre', 'tag', 'same', 'drop', 'skip'] as const;

export class SetTaxonomyListsEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

export class CreateTaxonomyWordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TAXONOMY_WORD_LENGTH)
  name!: string;

  @IsIn(KINDS)
  kind!: TaxonomyListKind;

  /** A tag's heading in the pickers. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TAXONOMY_GROUP_LENGTH)
  group?: string | null;
}

export class UpdateTaxonomyWordDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TAXONOMY_WORD_LENGTH)
  name?: string;

  @IsOptional()
  @IsIn(KINDS)
  kind?: TaxonomyListKind;

  /** Null or blank takes the tag out of its group. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TAXONOMY_GROUP_LENGTH)
  group?: string | null;
}

export class SaveTaxonomyTranslationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TAXONOMY_TRANSLATION_WORD_LENGTH)
  word!: string;

  @IsIn(ACTIONS)
  action!: TaxonomyTranslationAction;

  @IsArray()
  @ArrayMaxSize(MAX_TAXONOMY_TRANSLATION_TARGETS)
  @IsString({ each: true })
  @MaxLength(MAX_TAXONOMY_WORD_LENGTH, { each: true })
  targets!: string[];
}

export class TaxonomyWaitingDecisionDto {
  @IsIn(DECISIONS)
  action!: (typeof DECISIONS)[number];

  @ValidateIf((dto: TaxonomyWaitingDecisionDto) => dto.action === 'same')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TAXONOMY_TRANSLATION_TARGETS)
  @IsString({ each: true })
  @MaxLength(MAX_TAXONOMY_WORD_LENGTH, { each: true })
  targets?: string[];

  @ValidateIf((dto: TaxonomyWaitingDecisionDto) => dto.action === 'skip')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  bookIds?: number[];
}

export class TaxonomyTidyPageDto {
  @IsInt()
  @Min(0)
  afterId!: number;

  @IsBoolean()
  apply!: boolean;
}
