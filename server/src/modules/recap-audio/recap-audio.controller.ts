import { Body, Controller, Get, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import type { PreviouslyAnswer, RecapVoiceAnswer } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SpeakDto } from './dto/speak.dto';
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
    sendMp3(reply, audio);
  }
}

/** Fork. The app's "Listen" buttons, and which server voice they use. */
@Controller('recap-audio')
export class RecapVoiceController {
  constructor(private readonly service: RecapAudioService) {}

  @Get('voice')
  voice(@CurrentUser() user: RequestUser): Promise<RecapVoiceAnswer> {
    return this.service.voice(user);
  }

  @Post('speak')
  @Throttle(AUDIO_THROTTLE)
  async speak(@Body() dto: SpeakDto, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply): Promise<void> {
    sendMp3(reply, await this.service.speak(dto.text, user));
  }
}

function sendMp3(reply: FastifyReply, audio: Buffer): void {
  void reply.header('Content-Type', 'audio/mpeg').header('Content-Length', audio.length).header('Cache-Control', 'private, no-store').send(audio);
}
