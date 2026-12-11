import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Permission } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiClient } from '../ai/ai-client.service';
import { AiError } from '../ai/ai-client.types';
import { AiSettingsService } from '../ai/ai-settings.service';
import { BookService } from '../book/book.service';
import { StoryTextService } from '../story-guides/story-text.service';
import { SceneSkipRepository } from './scene-skip.repository';
import { SceneSkipService } from './scene-skip.service';

const user = { id: 7, active: true, isSuperuser: false, permissions: [Permission.SceneSkipAccess] } as unknown as RequestUser;
const reader = { id: 8, active: true, isSuperuser: false, permissions: [] } as unknown as RequestUser;

const paragraphs = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} tells part of the story at some length so the passage fills up nicely.`);
const sectionText = paragraphs.join('');
const blocks = paragraphs.reduce<number[]>((starts, _, i) => [...starts, i === 0 ? 0 : starts[i - 1] + paragraphs[i - 1].length], []);

const read = {
  key: 'k1',
  book: { kind: 'epub', languages: [], sections: [{ index: 0, linear: true, titles: ['One'], text: sectionText, blocks, hash: 'h', error: null }] },
  sections: [{ s: 0, title: 'One', chars: sectionText.length, h: 'h', start: 0, end: sectionText.length, words: 600 }],
};

describe('SceneSkipService', () => {
  let service: SceneSkipService;
  const repository = { files: vi.fn(), find: vi.fn(), start: vi.fn(), progress: vi.fn(), finish: vi.fn(), failStale: vi.fn() };
  const books = { verifyBookAccess: vi.fn() };
  const texts = { file: vi.fn(), cached: vi.fn(), read: vi.fn(), current: vi.fn() };
  const ai = { resolveSlot: vi.fn(), complete: vi.fn() };
  const aiSettings = { isFeatureEnabled: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.files.mockResolvedValue([
      { id: 3, format: 'm4b', role: 'content' },
      { id: 4, format: 'epub', role: 'content' },
    ]);
    repository.find.mockResolvedValue(null);
    repository.start.mockImplementation((row: object) => Promise.resolve({ ...row, scenes: [], done: 0, error: null, finishedAt: null }));
    texts.file.mockResolvedValue({ id: 4, format: 'epub' });
    texts.read.mockResolvedValue(read);
    ai.resolveSlot.mockResolvedValue({ slot: 'sensitive', connectionId: 1, model: 'deepseek' });
    aiSettings.isFeatureEnabled.mockResolvedValue(true);
    const moduleRef = await Test.createTestingModule({
      providers: [
        SceneSkipService,
        { provide: SceneSkipRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: StoryTextService, useValue: texts },
        { provide: AiClient, useValue: ai },
        { provide: AiSettingsService, useValue: aiSettings },
      ],
    }).compile();
    service = moduleRef.get(SceneSkipService);
  });

  it('scans every passage and keeps the scenes it finds', async () => {
    ai.complete.mockImplementation(({ user: text }: { user: string }) =>
      Promise.resolve({
        json: { scenes: text.includes('Paragraph 5 ') ? [{ first: 'Paragraph 5 tells', last: 'Paragraph 6 tells part of the story' }] : [] },
        finish: 'stop',
        model: 'deepseek',
        usage: { input: 1, output: 1, cost: 0.001 },
        text: '',
      }),
    );
    const started = await service.scan(1, undefined, false, user);
    expect(started).toMatchObject({ state: 'running', fileId: 4 });
    await service.idle();
    expect(ai.complete).toHaveBeenCalledWith(expect.objectContaining({ feature: 'scene-skip', slot: 'sensitive', userId: 7 }));
    const [, finished] = repository.finish.mock.calls[0];
    expect(finished.state).toBe('ready');
    expect(finished.scenes).toHaveLength(1);
    expect(finished.scenes[0]).toMatchObject({ section: 0, start: blocks[5] });
    expect(finished.costMicros).toBeGreaterThan(0);
  });

  it('stops the scan when the budget runs out', async () => {
    ai.complete.mockRejectedValue(new AiError('budget', 'Budget used up'));
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith('k1', expect.objectContaining({ state: 'failed', error: 'Budget used up' }));
  });

  it('fails a scan the model mostly refuses', async () => {
    ai.complete.mockResolvedValue({ json: undefined, finish: 'refused', model: 'm', usage: { input: 1, output: 0 }, text: '' });
    await service.scan(1, undefined, false, user);
    await service.idle();
    const [, finished] = repository.finish.mock.calls[0];
    expect(finished.state).toBe('failed');
    expect(finished.error).toContain('turned down');
    expect(finished.costMicros).toBeNull();
  });

  it('counts what failed attempts were billed', async () => {
    const error = new AiError('invalid-json', 'bad reply');
    error.spent = { input: 1, output: 1, cost: 0.002 };
    ai.complete.mockRejectedValue(error);
    await service.scan(1, undefined, false, user);
    await service.idle();
    const [, finished] = repository.finish.mock.calls[0];
    expect(finished.state).toBe('failed');
    expect(finished.costMicros).toBe(2000);
  });

  it('carries on when progress cannot be saved', async () => {
    repository.progress.mockRejectedValue(new Error('db down'));
    ai.complete.mockResolvedValue({ json: { scenes: [] }, finish: 'stop', model: 'm', usage: { input: 1, output: 1, cost: 0 }, text: '' });
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith('k1', expect.objectContaining({ state: 'ready' }));
  });

  it('saves the text key before the scan starts', async () => {
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(texts.current).toHaveBeenCalledBefore(repository.start);
    expect(repository.start).toHaveBeenCalledWith(expect.objectContaining({ textKey: 'k1' }), false);
  });

  it('keeps a finished scan unless asked to scan again', async () => {
    repository.find.mockResolvedValue({
      textKey: 'k1',
      state: 'ready',
      scenes: [],
      sections: [],
      done: 2,
      total: 2,
      error: null,
      finishedAt: new Date(),
    });
    await expect(service.scan(1, undefined, false, user)).resolves.toMatchObject({ state: 'ready' });
    expect(repository.start).not.toHaveBeenCalled();
  });

  it('refuses readers without the permission', async () => {
    await expect(service.scan(1, undefined, false, reader)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses when the feature is off or no model is chosen', async () => {
    aiSettings.isFeatureEnabled.mockResolvedValue(false);
    await expect(service.scan(1, undefined, false, user)).rejects.toBeInstanceOf(ForbiddenException);
    aiSettings.isFeatureEnabled.mockResolvedValue(true);
    ai.resolveSlot.mockRejectedValue(new AiError('slot-empty', 'none'));
    await expect(service.scan(1, undefined, false, user)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reports no scan from the cached text key without reading the book', async () => {
    texts.cached.mockResolvedValue({ textKey: 'k1' });
    await expect(service.status(1, undefined, reader)).resolves.toMatchObject({ state: 'none', fileId: 4, canScan: false });
    expect(texts.read).not.toHaveBeenCalled();
  });

  it('shows scenes only once a scan is ready', async () => {
    texts.cached.mockResolvedValue({ textKey: 'k1' });
    repository.find.mockResolvedValue({
      textKey: 'k1',
      state: 'running',
      scenes: [{ from: 0 }],
      sections: [],
      done: 1,
      total: 4,
      error: null,
      finishedAt: null,
    });
    await expect(service.status(1, 4, user)).resolves.toMatchObject({ state: 'running', scenes: [], done: 1, total: 4 });
  });
});
