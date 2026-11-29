import { Permission, STORYGRAPH_IMPORT_MAX_CSV_BYTES } from '@bookorbit/types';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AudiobookshelfHistoryImportDto, StorygraphHistoryImportDto } from './dto';
import { ReadHistoryImportService } from './read-history-import.service';

// Room for the CSV plus the JSON around it and the selected row keys.
const STORYGRAPH_BODY_LIMIT_BYTES = STORYGRAPH_IMPORT_MAX_CSV_BYTES + 4 * 1024 * 1024;

@Controller('read-history-import')
export class ReadHistoryImportController {
  constructor(private readonly service: ReadHistoryImportService) {}

  @Post('storygraph/preview')
  @HttpCode(200)
  @RequirePermission(Permission.StorygraphSync)
  @RouteConfig({ bodyLimit: STORYGRAPH_BODY_LIMIT_BYTES })
  previewStorygraph(@CurrentUser() user: RequestUser, @Body() dto: StorygraphHistoryImportDto) {
    return this.service.previewStorygraph(user, dto);
  }

  @Post('storygraph/apply')
  @HttpCode(200)
  @RequirePermission(Permission.StorygraphSync)
  @RouteConfig({ bodyLimit: STORYGRAPH_BODY_LIMIT_BYTES })
  applyStorygraph(@CurrentUser() user: RequestUser, @Body() dto: StorygraphHistoryImportDto) {
    return this.service.applyStorygraph(user, dto);
  }

  // The server calls an address the user typed, so this sits behind the same permission as the
  // existing Audiobookshelf library migration.
  @Post('audiobookshelf/preview')
  @HttpCode(200)
  @RequirePermission(Permission.ManageAppSettings)
  previewAudiobookshelf(@CurrentUser() user: RequestUser, @Body() dto: AudiobookshelfHistoryImportDto) {
    return this.service.previewAudiobookshelf(user, dto);
  }

  @Post('audiobookshelf/apply')
  @HttpCode(200)
  @RequirePermission(Permission.ManageAppSettings)
  applyAudiobookshelf(@CurrentUser() user: RequestUser, @Body() dto: AudiobookshelfHistoryImportDto) {
    return this.service.applyAudiobookshelf(user, dto);
  }
}
