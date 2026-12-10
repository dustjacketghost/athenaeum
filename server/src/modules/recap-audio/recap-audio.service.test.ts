import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SeriesRecapResponse } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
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
  let service: RecapAudioService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'recap-audio-'));
    seriesRecap = vi.fn().mockResolvedValue(recapAnswer('Ada left home.'));
    synthesize = vi.fn().mockImplementation(({ text }: { text: string }) => Promise.resolve(Buffer.from(`[${text}]`)));
    providers = [{ id: '1', name: 'Kokoro', type: 'openai-compatible' }];
    prefs = { providerId: '1', voiceId: 'af_heart', speed: 1.1 };
    voices = { '1': [{ id: 'af_bella' }, { id: 'af_heart' }] };
    service = new RecapAudioService(
      { seriesRecap } as unknown as StoryRecapService,
      {
        synthesize,
        getUserPreferences: vi.fn(() => Promise.resolve(prefs)),
        getAvailableProviderInfos: vi.fn(() => Promise.resolve(providers)),
        getVoices: vi.fn((id: string) => Promise.resolve(voices[id] ?? [])),
      } as unknown as TtsService,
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
      speed: 1.1,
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

  it('keeps nothing when making the audio fails', async () => {
    synthesize.mockRejectedValueOnce(new Error('provider down'));
    await expect(service.audio(2, user)).rejects.toThrow('provider down');
    await expect(service.previously(2, user)).resolves.toMatchObject({ audioReady: false });
  });
});
