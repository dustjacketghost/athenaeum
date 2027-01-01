import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Permission } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiClient } from '../ai/ai-client.service';
import { AiError } from '../ai/ai-client.types';
import { AiSettingsService } from '../ai/ai-settings.service';
import { BookService } from '../book/book.service';
import { ExplicitContentService } from '../explicit-content/explicit-content.service';
import { TextLocatorService } from '../position-converter/text-locator.service';
import { StoryTextService } from '../story-guides/story-text.service';
import { SceneSkipRuleService } from './scene-skip-rule.service';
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

const scannedAt = new Date('2026-12-21T10:00:00Z');

describe('SceneSkipService', () => {
  let service: SceneSkipService;
  const repository = {
    files: vi.fn(),
    find: vi.fn(),
    start: vi.fn(),
    progress: vi.fn(),
    finish: vi.fn(),
    failStale: vi.fn(),
    filesWithText: vi.fn(),
    filesWithScenes: vi.fn(),
    filesWithoutScenes: vi.fn(),
    costHistory: vi.fn(),
  };
  const rule = { matches: vi.fn() };
  const explicit = { markScanned: vi.fn(), clearScanned: vi.fn(), flaggedFile: vi.fn() };
  const locator = { placeQuotes: vi.fn() };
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
    repository.filesWithText.mockResolvedValue([
      { bookId: 1, fileId: 4 },
      { bookId: 2, fileId: 9 },
    ]);
    explicit.markScanned.mockResolvedValue([1, 2]);
    repository.filesWithoutScenes.mockResolvedValue([{ bookId: 1, fileId: 4, scannedAt }]);
    explicit.clearScanned.mockResolvedValue([1]);
    rule.matches.mockResolvedValue(true);
    repository.costHistory.mockResolvedValue({ scans: 0, costMicros: 0, chars: 0 });
    const moduleRef = await Test.createTestingModule({
      providers: [
        SceneSkipService,
        { provide: SceneSkipRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: StoryTextService, useValue: texts },
        { provide: AiClient, useValue: ai },
        { provide: AiSettingsService, useValue: aiSettings },
        { provide: ExplicitContentService, useValue: explicit },
        { provide: TextLocatorService, useValue: locator },
        { provide: SceneSkipRuleService, useValue: rule },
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
    expect(finished.missed).toBe(0);
  });

  it('stops the scan when the budget runs out', async () => {
    ai.complete.mockRejectedValue(new AiError('budget', 'Budget used up'));
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith('k1', expect.objectContaining({ state: 'failed', error: 'Budget used up' }));
  });

  it('counts the passages it could not read on a finished scan', async () => {
    const long = Array.from({ length: 800 }, (_, i) => `Paragraph ${i} tells part of the story at some length so the passage fills up nicely.`);
    const longText = long.join('');
    const longBlocks = long.reduce<number[]>((starts, _, i) => [...starts, i === 0 ? 0 : starts[i - 1] + long[i - 1].length], []);
    texts.read.mockResolvedValue({
      key: 'k1',
      book: { ...read.book, sections: [{ ...read.book.sections[0], text: longText, blocks: longBlocks }] },
      sections: [{ ...read.sections[0], chars: longText.length, end: longText.length, words: 12000 }],
    });
    let calls = 0;
    ai.complete.mockImplementation(() => {
      calls++;
      return Promise.resolve(
        calls === 1
          ? { json: undefined, finish: 'refused', model: 'm', usage: { input: 1, output: 0 }, text: '' }
          : { json: { scenes: [] }, finish: 'stop', model: 'm', usage: { input: 1, output: 1, cost: 0 }, text: '' },
      );
    });
    await service.scan(1, undefined, false, user);
    await service.idle();
    const [, finished] = repository.finish.mock.calls[0];
    expect(calls).toBeGreaterThan(5);
    expect(finished.state).toBe('ready');
    expect(finished.missed).toBe(1);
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

  it('marks every book holding the text explicit when the scan finds scenes', async () => {
    ai.complete.mockResolvedValue({
      json: { scenes: [{ first: 'Paragraph 5 tells', last: 'Paragraph 6 tells part of the story' }] },
      finish: 'stop',
      model: 'deepseek',
      usage: { input: 1, output: 1, cost: 0.001 },
      text: '',
    });
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(repository.filesWithText).toHaveBeenCalledWith('k1');
    expect(explicit.markScanned).toHaveBeenCalledWith([
      { bookId: 1, fileId: 4 },
      { bookId: 2, fileId: 9 },
    ]);
  });

  it('clears the flag instead of marking when the scan finds no scenes, and keeps the scan when marking fails', async () => {
    ai.complete.mockResolvedValue({ json: { scenes: [] }, finish: 'stop', model: 'deepseek', usage: { input: 1, output: 1, cost: 0 }, text: '' });
    await service.scan(1, undefined, false, user);
    await service.idle();
    expect(explicit.markScanned).not.toHaveBeenCalled();
    expect(repository.filesWithoutScenes).toHaveBeenCalledWith('k1');
    expect(explicit.clearScanned).toHaveBeenCalledWith([{ bookId: 1, fileId: 4, scannedAt }]);

    repository.find.mockResolvedValue({
      textKey: 'k1',
      state: 'ready',
      scenes: [{ first: 'x' }],
      sections: [],
      done: 1,
      total: 1,
      error: null,
      finishedAt: null,
    });
    explicit.markScanned.mockRejectedValue(new Error('db down'));
    await expect(service.scan(1, undefined, false, user)).resolves.toMatchObject({ state: 'ready' });
  });

  it('clears the flag from a finished scan with no scenes it hands back, and keeps the scan when clearing fails', async () => {
    const empty = { textKey: 'k1', state: 'ready', scenes: [], sections: [], done: 1, total: 1, error: null, finishedAt: null };
    repository.find.mockResolvedValue(empty);
    await expect(service.scan(1, undefined, false, user)).resolves.toMatchObject({ state: 'ready' });
    expect(explicit.clearScanned).toHaveBeenCalledWith([{ bookId: 1, fileId: 4, scannedAt }]);
    expect(explicit.markScanned).not.toHaveBeenCalled();

    explicit.clearScanned.mockRejectedValue(new Error('db down'));
    await expect(service.scan(1, undefined, false, user)).resolves.toMatchObject({ state: 'ready' });
  });

  it('lists the flagged passages, placed in the file, for people who edit metadata or use scene skip', async () => {
    const editor = { id: 9, active: true, isSuperuser: false, permissions: [Permission.LibraryEditMetadata] } as unknown as RequestUser;
    texts.cached.mockResolvedValue({ textKey: 'k1' });
    repository.find.mockResolvedValue({
      textKey: 'k1',
      state: 'ready',
      scenes: [
        { section: 0, start: 0, endSection: 0, end: 10, from: 0.061, to: 0.07, first: 'She pulled him closer.', last: 'End.' },
        { section: 2, start: 0, endSection: 2, end: 10, from: 0.5, to: 0.6, first: 'Nowhere to be found.', last: 'End.' },
      ],
      sections: [{ section: 0, chars: 10, title: 'Chapter 4' }],
      finishedAt: new Date('2026-12-11T10:00:00Z'),
    });
    locator.placeQuotes.mockResolvedValue([{ cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:22)', chapterIndex: 1, status: 'exact' }, null]);

    await expect(service.passages(1, undefined, editor)).resolves.toEqual({
      fileId: 4,
      scannedAt: '2026-12-11T10:00:00.000Z',
      passages: [
        { chapter: 'Chapter 4', percent: 6, first: 'She pulled him closer.', cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:22)' },
        { chapter: null, percent: 50, first: 'Nowhere to be found.', cfi: null },
      ],
    });
    expect(locator.placeQuotes).toHaveBeenCalledWith(4, [{ text: 'She pulled him closer.' }, { text: 'Nowhere to be found.' }]);
    await expect(service.passages(1, undefined, user)).resolves.toMatchObject({ fileId: 4 });
    await expect(service.passages(1, undefined, reader)).rejects.toThrow(ForbiddenException);
  });

  it('shows the scenes of the file whose scan marked the book', async () => {
    const editor = { id: 9, active: true, isSuperuser: false, permissions: [Permission.LibraryEditMetadata] } as unknown as RequestUser;
    repository.files.mockResolvedValue([
      { id: 4, format: 'epub', role: 'content' },
      { id: 7, format: 'epub', role: 'content' },
    ]);
    explicit.flaggedFile.mockResolvedValue(7);
    await expect(service.passages(1, undefined, editor)).resolves.toMatchObject({ fileId: 7 });
    expect(texts.file).toHaveBeenCalledWith(7);
    explicit.flaggedFile.mockResolvedValue(99);
    await expect(service.passages(1, undefined, editor)).resolves.toMatchObject({ fileId: 4 });
  });

  it('lets the app scan only books that meet the rule, and the website scan any book', async () => {
    rule.matches.mockResolvedValue(false);
    texts.cached.mockResolvedValue({ textKey: 'k1' });
    await expect(service.status(1, undefined, user)).resolves.toMatchObject({ state: 'none', canScan: false, matchesRule: false });
    await expect(service.scan(1, undefined, false, user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.start).not.toHaveBeenCalled();
    await expect(service.scan(1, undefined, false, user, true)).resolves.toMatchObject({ state: 'running', matchesRule: false });
    await service.idle();
  });

  it('shows what a finished scan cost only to people who manage settings', async () => {
    const manager = { ...user, permissions: [Permission.SceneSkipAccess, Permission.ManageAppSettings] } as unknown as RequestUser;
    texts.cached.mockResolvedValue({ textKey: 'k1' });
    repository.find.mockResolvedValue({
      textKey: 'k1',
      state: 'ready',
      scenes: [],
      sections: [],
      done: 2,
      total: 2,
      error: null,
      model: 'deepseek',
      costMicros: 15_000,
      finishedAt: new Date(),
    });
    await expect(service.status(1, undefined, manager)).resolves.toMatchObject({ cost: 0.015, model: 'deepseek' });
    await expect(service.status(1, undefined, user)).resolves.toMatchObject({ cost: null, model: null });
  });

  it('tells how a scan ended, so a queue can stop on errors every scan would meet', async () => {
    ai.complete.mockRejectedValue(new AiError('budget', 'Budget used up'));
    const started = await service.begin(1, undefined, false, 7);
    await expect(started.finished).resolves.toEqual({ state: 'failed', stoppedBy: 'budget', error: 'Budget used up' });
  });

  it('estimates a scan from the model prices, then from earlier scans on the model', async () => {
    ai.resolveSlot.mockResolvedValue({ slot: 'sensitive', connectionId: 1, model: 'deepseek', prices: { input: 1, output: 2 } });
    texts.cached.mockResolvedValue({ textKey: 'k1', words: 600 });
    const byPrices = await service.estimate(1, undefined, user);
    expect(byPrices).toMatchObject({ fileId: 4, words: 600, model: 'deepseek', basis: 'prices', matchesRule: true });
    expect(byPrices.passages).toBeGreaterThan(0);
    expect(byPrices.cost).toBeGreaterThan(0);

    repository.costHistory.mockResolvedValue({ scans: 3, costMicros: 30_000, chars: 3_000_000 });
    const byHistory = await service.estimate(1, undefined, user);
    expect(byHistory).toMatchObject({ basis: 'history', scans: 3 });
    const perChar = 30_000 / 3_000_000 / 1_000_000;
    expect(byHistory.cost).toBeGreaterThan(sectionText.length * perChar * 0.9);
    expect(byHistory.cost).toBeLessThan(sectionText.length * perChar * 1.1);
  });
});
