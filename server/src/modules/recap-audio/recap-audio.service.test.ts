import { mkdtemp, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SeriesRecapResponse } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { AiUserAllowanceService } from '../ai/ai-user-allowance.service';
import type { StoryRecapService } from '../story-recap/story-recap.service';
import type { TtsService } from '../tts/tts.service';
import { RecapAudioService } from './recap-audio.service';

const user = { id: 5 } as RequestUser;

function recapAnswer(text: string | null): SeriesRecapResponse {
  return {
    canWrite: true,
    series: [
      {
        seriesId: 1,
        seriesName: 'The Saga',
        seriesIndex: '2',
        storySoFar: null,
        earlier: [
          {
            bookId: 1,
            title: 'Book 1',
            seriesIndex: '1',
            hasGuide: true,
            recap: text === null ? null : { text, writtenAt: '2026-12-01T00:00:00Z', outdated: false },
            cast: [],
          },
        ],
      },
    ],
  } as SeriesRecapResponse;
}

describe('RecapAudioService', () => {
  let dir: string;
  let seriesRecap: ReturnType<typeof vi.fn>;
  let synthesize: ReturnType<typeof vi.fn>;
  let providers: { id: string; name: string; type: string }[];
  let prefs: { providerId: string | null; voiceId: string | null; speed: number } | null;
  let voices: Record<string, { id: string }[]>;
  let assertAvailable: ReturnType<typeof vi.fn>;
  let service: RecapAudioService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'recap-audio-'));
    seriesRecap = vi.fn().mockResolvedValue(recapAnswer('Ada left home.'));
    synthesize = vi.fn().mockImplementation(({ text }: { text: string }) => Promise.resolve(Buffer.from(`[${text}]`)));
    providers = [{ id: '1', name: 'Kokoro', type: 'openai-compatible' }];
    prefs = { providerId: '1', voiceId: 'af_heart', speed: 1.1 };
    voices = { '1': [{ id: 'af_bella' }, { id: 'af_heart' }] };
    assertAvailable = vi.fn().mockResolvedValue(undefined);
    service = new RecapAudioService(
      { seriesRecap } as unknown as StoryRecapService,
      {
        synthesize,
        getUserPreferences: vi.fn(() => Promise.resolve(prefs)),
        getAvailableProviderInfos: vi.fn(() => Promise.resolve(providers)),
        getVoices: vi.fn((id: string) => Promise.resolve(voices[id] ?? [])),
      } as unknown as TtsService,
      { assertAvailable } as unknown as AiUserAllowanceService,
      { appDataPath: dir, bookDockPath: dir, libraryBrowseRoot: '/' },
    );
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('describes the recap, the voice and whether audio is ready', async () => {
    await expect(service.previously(2, user)).resolves.toEqual({
      recap: { seriesName: 'The Saga', bookTitle: 'Book 1', text: 'Ada left home.' },
      writable: null,
      voiceReady: true,
      audioReady: false,
    });
    expect(seriesRecap).toHaveBeenCalledWith(2, user);
  });

  it("makes audio once with the reader's voice and serves the saved copy after", async () => {
    const first = await service.audio(2, user);
    expect(first.toString()).toBe('[Previously in The Saga. Ada left home.]');
    expect(synthesize).toHaveBeenCalledWith({
      text: 'Previously in The Saga. Ada left home.',
      providerId: '1',
      voiceId: 'af_heart',
      speed: 1,
      format: 'mp3',
    });

    const again = await service.audio(2, user);
    expect(again.equals(first)).toBe(true);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect((await readdir(join(dir, 'recap-audio'))).filter((f) => f.endsWith('.mp3'))).toHaveLength(1);
    await expect(service.previously(2, user)).resolves.toMatchObject({ audioReady: true });
  });

  it('falls back to the first provider and its default voice', async () => {
    prefs = { providerId: '9', voiceId: 'gone', speed: 1 };
    await service.audio(2, user);
    expect(synthesize).toHaveBeenCalledWith(expect.objectContaining({ providerId: '1', voiceId: 'af_bella', speed: 1 }));
  });

  it("makes new audio when the provider's first voice changes", async () => {
    prefs = null;
    await service.audio(2, user);
    voices = { '1': [{ id: 'af_heart' }] };
    await service.audio(2, user);
    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ voiceId: 'af_heart' }));
  });

  it('keeps a saved voice even when the provider lists none', async () => {
    voices = {};
    await expect(service.previously(2, user)).resolves.toMatchObject({ voiceReady: true });
  });

  it('is not ready without a voice to speak with', async () => {
    prefs = null;
    voices = {};
    await expect(service.previously(2, user)).resolves.toMatchObject({ voiceReady: false });
    await expect(service.audio(2, user)).rejects.toMatchObject({ response: { errorCode: 'PREVIOUSLY_NO_VOICE' } });
  });

  it('keeps nothing when the provider sends back no audio', async () => {
    synthesize.mockResolvedValueOnce(Buffer.alloc(0));
    await expect(service.audio(2, user)).rejects.toThrow('returned no audio');
    await expect(service.previously(2, user)).resolves.toMatchObject({ audioReady: false });
  });

  it('shares one making between callers that ask at once', async () => {
    await Promise.all([service.audio(2, user), service.audio(2, user)]);
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('says why there is nothing to play', async () => {
    providers = [];
    await expect(service.previously(2, user)).resolves.toMatchObject({ voiceReady: false, audioReady: false });
    await expect(service.audio(2, user)).rejects.toMatchObject({ response: { errorCode: 'PREVIOUSLY_NO_VOICE' } });

    seriesRecap.mockResolvedValue(recapAnswer(null));
    await expect(service.previously(2, user)).resolves.toMatchObject({ recap: null, writable: { bookId: 1, title: 'Book 1' } });
    await expect(service.audio(2, user)).rejects.toMatchObject({ response: { errorCode: 'PREVIOUSLY_NO_RECAP' } });
  });

  it('makes nothing new for someone whose AI allowance is used up, but still plays saved audio', async () => {
    await service.audio(2, user);
    assertAvailable.mockRejectedValue(new Error('used up'));

    await expect(service.audio(2, user)).resolves.toBeInstanceOf(Buffer);
    seriesRecap.mockResolvedValue(recapAnswer('Ada came back.'));
    await expect(service.audio(2, user)).rejects.toThrow('used up');
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it("records at normal speed whatever the reader's website speed, since the app sets its own", async () => {
    await service.audio(2, user);
    prefs = { providerId: '1', voiceId: 'af_heart', speed: 1.5 };
    await service.audio(2, user);

    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(synthesize).toHaveBeenCalledWith(expect.objectContaining({ speed: 1 }));
  });

  it('names the voice the app will use', async () => {
    await expect(service.voice(user)).resolves.toEqual({ ready: true, provider: 'Kokoro', voice: 'af_heart' });
    providers = [];
    await expect(service.voice(user)).resolves.toEqual({ ready: false, provider: null, voice: null });
  });

  it('reads any text aloud once and keeps it, sharing the saved recap audio', async () => {
    const recap = await service.audio(2, user);
    const same = await service.speak('  Previously in The Saga.\nAda left home. ', user);
    expect(same.equals(recap)).toBe(true);
    expect(synthesize).toHaveBeenCalledTimes(1);

    const answer = await service.speak('Ada is the captain.', user);
    expect(answer.toString()).toBe('[Ada is the captain.]');
    await service.speak('Ada is the captain.', user);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('reads nothing aloud without a voice or with the AI allowance used up', async () => {
    assertAvailable.mockRejectedValueOnce(new Error('used up'));
    await expect(service.speak('Hello.', user)).rejects.toThrow('used up');
    providers = [];
    await expect(service.speak('Hello.', user)).rejects.toMatchObject({ response: { errorCode: 'PREVIOUSLY_NO_VOICE' } });
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('deletes audio nobody has played for 90 days and leftover parts, and keeps the rest', async () => {
    await service.audio(2, user);
    const folder = join(dir, 'recap-audio');
    const old = new Date('2026-01-01T00:00:00Z');
    await writeFile(join(folder, 'old.mp3'), 'old');
    await writeFile(join(folder, 'crashed.mp3.1.part'), 'part');
    await writeFile(join(folder, 'notes.txt'), 'keep');
    await utimes(join(folder, 'old.mp3'), old, old);
    await utimes(join(folder, 'crashed.mp3.1.part'), old, old);
    await utimes(join(folder, 'notes.txt'), old, old);

    await expect(service.prune(new Date('2026-12-11T00:00:00Z'))).resolves.toBe(2);
    const left = await readdir(folder);
    expect(left).toContain('notes.txt');
    expect(left.filter((f) => f.endsWith('.mp3'))).toHaveLength(1);
  });

  it('counts a play as use, so played audio is not deleted', async () => {
    await service.audio(2, user);
    const folder = join(dir, 'recap-audio');
    const [name] = (await readdir(folder)).filter((f) => f.endsWith('.mp3'));
    const old = new Date('2026-01-01T00:00:00Z');
    await utimes(join(folder, name!), old, old);

    await service.audio(2, user);
    await vi.waitFor(async () => expect((await stat(join(folder, name!))).mtimeMs).toBeGreaterThan(old.getTime()));
    await expect(service.prune()).resolves.toBe(0);
  });

  it('has nothing to delete before any audio is made', async () => {
    await expect(service.prune()).resolves.toBe(0);
  });

  it('keeps nothing when making the audio fails', async () => {
    synthesize.mockRejectedValueOnce(new Error('provider down'));
    await expect(service.audio(2, user)).rejects.toThrow('provider down');
    await expect(service.previously(2, user)).resolves.toMatchObject({ audioReady: false });
  });
});
