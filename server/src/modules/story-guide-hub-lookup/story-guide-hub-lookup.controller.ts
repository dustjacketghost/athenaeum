import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Permission, type StoryGuideHubLookup } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { StoryGuideHubLookupService } from './story-guide-hub-lookup.service';

/** Each lookup may call BookOrbit Guides; a person opens Build a few times a minute at most. */
const LOOKUP_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/** Fork. BookOrbit Guides, asked before a story guide is built. */
@Controller('books/:bookId/story-guide')
export class StoryGuideHubLookupController {
  constructor(private readonly service: StoryGuideHubLookupService) {}

  @Get('hub-lookup')
  @Throttle(LOOKUP_THROTTLE)
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  lookup(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<StoryGuideHubLookup> {
    return this.service.lookup(bookId, user);
  }
}
