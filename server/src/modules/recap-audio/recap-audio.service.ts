import { createHash } from 'node:crypto';
import { mkdir, opendir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { BadGatewayException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import type { PreviouslyAnswer } from '@bookorbit/types';

import { storageConfig } from '../../config/config';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AiUserAllowanceService } from '../ai/ai-user-allowance.service';
import { StoryRecapService } from '../story-recap/story-recap.service';
import { TtsService } from '../tts/tts.service';
import { previouslyText, recapChunks, writableEarlierBook, type PreviouslyText } from './recap-audio-text';

interface Voice {
  providerId: string;
  voiceId: string;
  speed: number;
}

/** Audio nobody has played for this long is deleted; it is made again the next time it is asked for. */
const UNPLAYED_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
/** Speeds are kept to steps of 0.05, so nudging the speed cannot make an endless run of new audio. */
const SPEED_STEPS_PER_UNIT = 20;

function coded(errorCode: string, message: string): { message: string; errorCode: string } {
  return { message, errorCode };
}

/**
 * Fork. "Previously..." for the app: the series recap a later book starts with, read aloud by the
 * reader's text-to-speech voice. Audio is made once per recap and voice and kept on disk, so a paid
 * voice is paid for once. New audio counts as AI work: someone whose monthly AI allowance is used up
 * can still play what is already made, but nothing new is made for them.
 */
@Injectable()
export class RecapAudioService {
  private readonly logger = new Logger(RecapAudioService.name);
  private readonly dir: string;
  private readonly making = new Map<string, Promise<Buffer>>();

  constructor(
    private readonly recaps: StoryRecapService,
    private readonly tts: TtsService,
    private readonly allowances: AiUserAllowanceService,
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
      const audio = await readFile(file);
      void utimes(file, new Date(), new Date()).catch(() => undefined);
      return audio;
    } catch {
      const running = this.making.get(file);
      if (running) return running;
      await this.allowances.assertAvailable(user);
      const saved = await readFile(file).catch(() => null);
      if (saved) return saved;
      const started = this.making.get(file);
      if (started) return started;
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
   * The reader's saved voice (already checked against the provider's list when preferences load), else
   * the first listed voice of the provider. Always a real voice id, so the saved audio follows it.
   */
  private async voiceFor(user: RequestUser): Promise<Voice | null> {
    const [prefs, providers] = await Promise.all([this.tts.getUserPreferences(user.id), this.tts.getAvailableProviderInfos()]);
    if (providers.length === 0) return null;
    const own = prefs?.providerId && providers.some((p) => p.id === prefs.providerId) ? prefs.providerId : null;
    const providerId = own ?? providers[0]!.id;
    const saved = own ? prefs?.voiceId?.trim() : undefined;
    const voiceId = saved || (await this.tts.getVoices(providerId).catch(() => []))[0]?.id?.trim();
    if (!voiceId) return null;
    return { providerId, voiceId, speed: Math.round((prefs?.speed ?? 1) * SPEED_STEPS_PER_UNIT) / SPEED_STEPS_PER_UNIT };
  }

  /** Once a day: deletes audio that has not been played for a long time, and parts a crash left behind. */
  @Cron('0 41 3 * * *')
  async prune(now: Date = new Date()): Promise<number> {
    const started = Date.now();
    const cutoff = now.getTime() - UNPLAYED_KEEP_MS;
    let removed = 0;
    try {
      for await (const entry of await opendir(this.dir)) {
        if (!entry.isFile() || !(entry.name.endsWith('.mp3') || entry.name.endsWith('.part'))) continue;
        const file = join(this.dir, entry.name);
        if ((await stat(file)).mtimeMs >= cutoff) continue;
        await rm(file, { force: true });
        removed++;
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return removed;
      this.logger.warn(
        `[recap_audio.prune] [fail] durationMs=${Date.now() - started} removed=${removed} errorClass=${err instanceof Error ? err.constructor.name : 'Error'} error="${sanitizeLogValue(err instanceof Error ? err.message : String(err))}" - recap audio cleanup failed`,
      );
      return removed;
    }
    if (removed > 0)
      this.logger.log(`[recap_audio.prune] [end] durationMs=${Date.now() - started} removed=${removed} - unplayed recap audio deleted`);
    return removed;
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
