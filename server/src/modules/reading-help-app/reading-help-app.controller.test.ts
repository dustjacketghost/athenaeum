import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { FastifyReply } from 'fastify';
import { EventEmitter } from 'node:events';

import type { RequestUser } from '../../common/types/request-user';
import type { ReadingHelpDto } from '../reading-help/dto/reading-help.dto';
import type { ReadingHelpService } from '../reading-help/reading-help.service';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { ReadingHelpAppController } from './reading-help-app.controller';

const user = { id: 5 } as RequestUser;
const dto = { kind: 'term', fileId: 9, language: 'en', term: 'Ada', passages: ['Ada waved.'] } as ReadingHelpDto;

function fakeReply() {
  const raw = Object.assign(new EventEmitter(), {
    writableEnded: false,
    destroyed: false,
    writeHead: vi.fn(),
    write: vi.fn(),
    end: vi.fn(() => {
      raw.writableEnded = true;
    }),
  });
  return { reply: { raw } as unknown as FastifyReply, raw };
}

describe('ReadingHelpAppController', () => {
  it('has no App Attest guard, only the AI allowance guard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ReadingHelpAppController)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, ReadingHelpAppController.prototype.answer)).toEqual([AiAllowanceGuard]);
  });

  it('streams the answer as server-sent events for the current user', async () => {
    const answer = vi.fn().mockResolvedValue([
      { type: 'delta', text: 'Ada is ' },
      { type: 'done', text: 'Ada is a pilot.', cached: false, careful: false },
    ]);
    const controller = new ReadingHelpAppController({ answer } as unknown as ReadingHelpService);
    const { reply, raw } = fakeReply();

    await controller.answer(dto, user, reply);

    expect(answer).toHaveBeenCalledWith(user, dto, expect.any(AbortSignal));
    expect(raw.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream; charset=utf-8' }));
    expect(raw.write).toHaveBeenNthCalledWith(1, 'data: {"type":"delta","text":"Ada is "}\n\n');
    expect(raw.write).toHaveBeenNthCalledWith(2, 'data: {"type":"done","text":"Ada is a pilot.","cached":false,"careful":false}\n\n');
    expect(raw.end).toHaveBeenCalled();
    expect(raw.listenerCount('close')).toBe(0);
  });

  it('lets an error found before the answer starts reach the client as JSON', async () => {
    const answer = vi.fn().mockRejectedValue(new ForbiddenException({ errorCode: 'READING_HELP_OFF' }));
    const controller = new ReadingHelpAppController({ answer } as unknown as ReadingHelpService);
    const { reply, raw } = fakeReply();

    await expect(controller.answer(dto, user, reply)).rejects.toBeInstanceOf(ForbiddenException);
    expect(raw.writeHead).not.toHaveBeenCalled();
    expect(raw.listenerCount('close')).toBe(0);
  });

  it('cancels the answer when the app hangs up', async () => {
    let seen: AbortSignal | undefined;
    const { reply, raw } = fakeReply();
    async function* events(signal: AbortSignal) {
      yield { type: 'delta', text: 'Ada' };
      raw.emit('close');
      await Promise.resolve();
      expect(signal.aborted).toBe(true);
      yield { type: 'delta', text: ' more' };
    }
    const answer = vi.fn((_user: RequestUser, _dto: ReadingHelpDto, signal: AbortSignal) => {
      seen = signal;
      return Promise.resolve(events(signal));
    });
    const controller = new ReadingHelpAppController({ answer } as unknown as ReadingHelpService);

    await controller.answer(dto, user, reply);

    expect(seen?.aborted).toBe(true);
    expect(raw.write).toHaveBeenCalledTimes(1);
  });
});
