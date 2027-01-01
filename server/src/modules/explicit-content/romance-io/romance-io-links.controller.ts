import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import {
  Permission,
  type IgnoreRomanceIoBooksResult,
  type RomanceIoBookResult,
  type RomanceIoCandidate,
  type RomanceIoLinksPage,
} from '@bookorbit/types';

import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../../common/types/request-user';
import { IgnoreRomanceIoBooksDto, LinkRomanceIoBookDto, ListRomanceIoLinksDto, SearchRomanceIoDto } from '../dto/romance-io-links.dto';
import { RomanceIoLinksService } from './romance-io-links.service';

/** Fork: Tools > Linked Books, the Romance.io side. */
@Controller('explicit-content/romance-io/links')
@RequirePermission(Permission.ManageMetadataConfig)
export class RomanceIoLinksController {
  constructor(private readonly links: RomanceIoLinksService) {}

  @Get()
  list(@Query() query: ListRomanceIoLinksDto, @CurrentUser() user: RequestUser): Promise<RomanceIoLinksPage> {
    return this.links.list(query, user);
  }

  @Get('search')
  search(@Query() query: SearchRomanceIoDto): Promise<RomanceIoCandidate[]> {
    return this.links.search(query);
  }

  @Post('ignore')
  @HttpCode(HttpStatus.OK)
  setIgnored(@Body() dto: IgnoreRomanceIoBooksDto, @CurrentUser() user: RequestUser): Promise<IgnoreRomanceIoBooksResult> {
    return this.links.setIgnored(dto, user);
  }

  @Put(':bookId')
  link(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Body() dto: LinkRomanceIoBookDto,
    @CurrentUser() user: RequestUser,
  ): Promise<RomanceIoBookResult> {
    return this.links.link(bookId, dto.romanceIo, user);
  }
}
