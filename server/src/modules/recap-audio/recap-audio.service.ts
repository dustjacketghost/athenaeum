import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { BadGatewayException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { PreviouslyAnswer } from '@bookorbit/types';

import { storageConfig } from '../../config/config';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { StoryRecapService } from '../story-recap/story-recap.service';
import { TtsService } from '../tts/tts.service';
import { previouslyText, recapChunks, writableEarlierBook, type PreviouslyText } from './recap-audio-text';

interface Voice {
  providerId: string;
  voiceId: string;
  speed: number;
}

function coded(errorCode: string, message: string): { message: string; errorCode: string } {
  return { message, errorCode };
}

/**
 * Fork. "Previously..." for the app: the series recap a later book starts with, read aloud by the
 * reader's text-to-speech voice. Audio is made once per recap and voice and kept on disk, so a paid
 * voice is paid for once.
 */
@Injectable()
export class RecapAudioService {
  private readonly logger = new Logger(RecapAudioService.name);
  private readonly dir: string;
  private readonly making = new Map<string, Promise<Buffer>>();

  constructor(
    private readonly recaps: StoryRecapService,
    private readonly tts: TtsService,
    @Inject(storageConfig.KEY) storage: ConfigType<typeof storageConfig>,
  ) {
    this.dir = join(storage.appDataPath, 'recap-audio');
  }

  async previously(bookId: number, user: RequestUser): Promise<PreviouslyAnswer> {
    const answer = await this.recaps.seriesRecap(bookId, user);
    const recap = previouslyText(answer);
    const voice = await this.voiceFor(user);
    return {
      recap: recap && { seriesName: recap.seriesName, bookTitle: recap.bookTitle, text: recap.text },
      writable: recap ? null : writableEarlierBook(answer),
      voiceReady: voice !== null,
      audioReady: recap !== null && voice !== null && (await this.exists(this.fileFor(recap, voice))),
    };
  }

  async audio(bookId: number, user: RequestUser): Promise<Buffer> {
    const recap = previouslyText(await this.recaps.seriesRecap(bookId, user));
    if (!recap) throw new NotFoundException(coded('PREVIOUSLY_NO_RECAP', 'No earlier book of this series has a recap yet'));
    const voice = await this.voiceFor(user);
    if (!voice) throw new ConflictException(coded('PREVIOUSLY_NO_VOICE', 'No text-to-speech voice is set up on the server'));
    const file = this.fileFor(recap, voice);
    try {
      return await readFile(file);
    } catch {
      const running = this.making.get(file);
      if (running) return running;
      const made = this.make(bookId, user, recap, voice, file).finally(() => this.making.delete(file));
      this.making.set(file, made);
      return made;
    }
  }

  private async make(bookId: number, user: RequestUser, recap: PreviouslyText, voice: Voice, file: string): Promise<Buffer> {
    const started = Date.now();
    const chunks = recapChunks(recap.spoken);
    this.logger.log(
      `[recap_audio.make] [start] bookId=${bookId} userId=${user.id} providerId=${voice.providerId} chunks=${chunks.length} chars=${recap.spoken.length} - making recap audio`,
    );
    try {
      const parts: Buffer[] = [];
      for (const text of chunks) {
        parts.push(await this.tts.synthesize({ text, providerId: voice.providerId, voiceId: voice.voiceId, speed: voice.speed, format: 'mp3' }));
      }
      const audio = Buffer.concat(parts);
      if (audio.length === 0) throw new BadGatewayException('The text-to-speech provider returned no audio');
      await mkdir(this.dir, { recursive: true });
      const partial = `${file}.${process.pid}.part`;
      await writeFile(partial, audio);
      await rename(partial, file);
      this.logger.log(
        `[recap_audio.make] [end] bookId=${bookId} userId=${user.id} durationMs=${Date.now() - started} bytes=${audio.length} - recap audio made`,
      );
      return audio;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[recap_audio.make] [fail] bookId=${bookId} userId=${user.id} durationMs=${Date.now() - started} errorClass=${err instanceof Error ? err.constructor.name : 'Error'} error="${sanitizeLogValue(error)}" - recap audio failed`,
      );
      throw err;
    }
  }

  /**
   * The reader's own voice when its provider still offers it, else that provider's first voice, else
   * the first provider's. Resolved to a real voice id so the saved audio follows the admin's voice list.
   */
  private async voiceFor(user: RequestUser): Promise<Voice | null> {
    const [prefs, providers] = await Promise.all([this.tts.getUserPreferences(user.id), this.tts.getAvailableProviderInfos()]);
    if (providers.length === 0) return null;
    const own = prefs?.providerId && providers.some((p) => p.id === prefs.providerId) ? prefs.providerId : null;
    const providerId = own ?? providers[0]!.id;
    const voices = await this.tts.getVoices(providerId).catch(() => []);
    const wanted = own ? prefs?.voiceId?.trim() : undefined;
    const voiceId = (wanted && voices.some((v) => v.id === wanted) ? wanted : voices[0]?.id)?.trim();
    if (!voiceId) return null;
    return { providerId, voiceId, speed: prefs?.speed ?? 1 };
  }

  private fileFor(recap: PreviouslyText, voice: Voice): string {
    const key = createHash('sha256')
      .update(JSON.stringify([voice.providerId, voice.voiceId, voice.speed, recap.spoken]))
      .digest('hex');
    return join(this.dir, `${key}.mp3`);
  }

  private async exists(file: string): Promise<boolean> {
    try {
      return (await stat(file)).isFile();
    } catch {
      return false;
    }
  }
}
