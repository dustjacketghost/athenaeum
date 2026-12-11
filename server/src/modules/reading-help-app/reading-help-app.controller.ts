import { Body, Controller, Post, Res, UseGuards } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import { Permission } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { READING_HELP_BODY_LIMIT_BYTES, ReadingHelpDto } from '../reading-help/dto/reading-help.dto';
import { ReadingHelpController } from '../reading-help/reading-help.controller';
import { ReadingHelpService } from '../reading-help/reading-help.service';

const ANSWER_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/**
 * Fork. Upstream's reading help for apps that cannot pass App Attest, such as the fork's own
 * Android app. Answered by upstream's own controller, so the request, the server-sent events, the
 * caps and the cache can never drift apart: only the attestation guard is left out, as
 * docs/APP_ATTESTATION.md allows for a fork's own routes.
 */
@Controller('reading-help')
export class ReadingHelpAppController {
  private readonly official: ReadingHelpController;

  constructor(readingHelp: ReadingHelpService) {
    this.official = new ReadingHelpController(readingHelp);
  }

  @Post()
  @RequirePermission(Permission.ReadingHelpAccess)
  @UseGuards(AiAllowanceGuard)
  @RouteConfig({ bodyLimit: READING_HELP_BODY_LIMIT_BYTES })
  @Throttle(ANSWER_THROTTLE)
  answer(@Body() dto: ReadingHelpDto, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply): Promise<void> {
    return this.official.answer(dto, user, reply);
  }
}
