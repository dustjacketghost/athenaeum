import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import {
  Permission,
  type TaxonomyDecisionResult,
  type TaxonomyListWord,
  type TaxonomyListsOverview,
  type TaxonomyTidyPage,
  type TaxonomyTranslation,
  type TaxonomyWaitingBook,
  type TaxonomyWaitingDecision,
  type TaxonomyWaitingList,
} from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateTaxonomyWordDto,
  SaveTaxonomyTranslationDto,
  SetTaxonomyListsEnabledDto,
  TaxonomyTidyPageDto,
  TaxonomyWaitingDecisionDto,
  UpdateTaxonomyWordDto,
} from './dto/taxonomy-lists.dto';
import { TaxonomyListsAdminService } from './taxonomy-lists-admin.service';

/** Fork. The genre and tag lists, their translations, and the words waiting for a decision. */
@Controller('taxonomy-lists')
@RequirePermission(Permission.ManageMetadataConfig)
export class TaxonomyListsController {
  constructor(private readonly service: TaxonomyListsAdminService) {}

  @Get()
  overview(): Promise<TaxonomyListsOverview> {
    return this.service.overview();
  }

  @Put('enabled')
  @HttpCode(HttpStatus.OK)
  setEnabled(@Body() dto: SetTaxonomyListsEnabledDto): Promise<{ enabled: boolean }> {
    return this.service.setEnabled(dto.enabled);
  }

  @Post('words')
  addWord(@Body() dto: CreateTaxonomyWordDto): Promise<TaxonomyListWord> {
    return this.service.addWord(dto.name, dto.kind, dto.group);
  }

  @Patch('words/:id')
  updateWord(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaxonomyWordDto): Promise<TaxonomyListWord> {
    return this.service.updateWord(id, dto);
  }

  @Delete('words/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteWord(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.deleteWord(id);
  }

  @Put('translations')
  @HttpCode(HttpStatus.OK)
  saveTranslation(@Body() dto: SaveTaxonomyTranslationDto): Promise<TaxonomyTranslation> {
    return this.service.saveTranslation(dto.word, dto.action, dto.targets);
  }

  @Delete('translations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteTranslation(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.deleteTranslation(id);
  }

  @Get('waiting')
  waiting(@CurrentUser() user: RequestUser): Promise<TaxonomyWaitingList> {
    return this.service.waiting(user);
  }

  @Get('waiting/:wordKey/books')
  waitingBooks(@Param('wordKey') wordKey: string, @CurrentUser() user: RequestUser): Promise<TaxonomyWaitingBook[]> {
    return this.service.waitingBooks(wordKey, user);
  }

  @Post('waiting/:wordKey/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('wordKey') wordKey: string,
    @Body() dto: TaxonomyWaitingDecisionDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TaxonomyDecisionResult> {
    return this.service.decide(wordKey, dto as TaxonomyWaitingDecision, user);
  }

  @Post('tidy')
  @HttpCode(HttpStatus.OK)
  tidy(@Body() dto: TaxonomyTidyPageDto, @CurrentUser() user: RequestUser): Promise<TaxonomyTidyPage> {
    return this.service.tidyPage(dto.afterId, dto.apply, user);
  }
}
