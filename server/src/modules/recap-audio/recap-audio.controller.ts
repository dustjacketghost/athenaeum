import { Controller, Get, Param, ParseIntPipe, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import type { PreviouslyAnswer } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { RecapAudioService } from './recap-audio.service';

/** Making audio can call a paid voice; a few in a row is plenty. */
const AUDIO_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/** Fork. "Previously..." before a later book of a series, for the fork's app. */
@Controller('books/:bookId/previously')
export class RecapAudioController {
  constructor(private readonly service: RecapAudioService) {}

  @Get()
  previously(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser): Promise<PreviouslyAnswer> {
    return this.service.previously(bookId, user);
  }

  @Get('audio')
  @Throttle(AUDIO_THROTTLE)
  async audio(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply): Promise<void> {
    const audio = await this.service.audio(bookId, user);
    void reply
      .header('Content-Type', 'audio/mpeg')
      .header('Content-Length', audio.length)
      .header('Cache-Control', 'private, max-age=3600')
      .send(audio);
  }
}
