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
import { ReadingHelpService } from '../reading-help/reading-help.service';

const ANSWER_THROTTLE = { default: { limit: 60, ttl: 60_000 } };
export const READING_HELP_APP_KEEP_ALIVE_MS = 15_000;

/**
 * Fork. Upstream's reading help for apps that cannot pass App Attest, such as the fork's own
 * Android app. Same request, same server-sent events, same caps and cache: only the attestation
 * guard is left out, as docs/APP_ATTESTATION.md allows for a fork's own routes.
 */
@Controller('reading-help')
export class ReadingHelpAppController {
  constructor(private readonly readingHelp: ReadingHelpService) {}

  @Post()
  @RequirePermission(Permission.ReadingHelpAccess)
  @UseGuards(AiAllowanceGuard)
  @RouteConfig({ bodyLimit: READING_HELP_BODY_LIMIT_BYTES })
  @Throttle(ANSWER_THROTTLE)
  async answer(@Body() dto: ReadingHelpDto, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply): Promise<void> {
    const hangUp = new AbortController();
    const handleClose = () => {
      if (!reply.raw.writableEnded) hangUp.abort();
    };
    reply.raw.on('close', handleClose);
    let keepAlive: NodeJS.Timeout | undefined;
    try {
      const events = await this.readingHelp.answer(user, dto, hangUp.signal);
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      keepAlive = setInterval(() => {
        if (!hangUp.signal.aborted) reply.raw.write(': keep-alive\n\n');
      }, READING_HELP_APP_KEEP_ALIVE_MS);
      for await (const event of events) {
        if (hangUp.signal.aborted) break;
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      }
      if (!reply.raw.writableEnded && !reply.raw.destroyed) reply.raw.end();
    } finally {
      if (keepAlive) clearInterval(keepAlive);
      reply.raw.off('close', handleClose);
    }
  }
}
