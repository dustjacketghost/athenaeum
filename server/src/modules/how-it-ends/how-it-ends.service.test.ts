import { ForbiddenException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Permission } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiClient } from '../ai/ai-client.service';
import { AiError } from '../ai/ai-client.types';
import { AiSettingsService } from '../ai/ai-settings.service';
import { BookService } from '../book/book.service';
import { StoryTextService } from '../story-guides/story-text.service';
import { HowItEndsRepository } from './how-it-ends.repository';
import { HowItEndsService, stoppedAt } from './how-it-ends.service';

const user = { id: 7, active: true, isSuperuser: false, permissions: [Permission.LibraryGenerateStoryGuide] } as unknown as RequestUser;
const reader = { id: 8, active: true, isSuperuser: false, permissions: [] } as unknown as RequestUser;

function section(index: number, title: string, length = 20_000) {
  const text = `Chapter ${index} text. `.padEnd(length, 'word ');
  return {
    source: { index, linear: true, titles: [title], text, blocks: [0], hash: 'h', error: null },
    story: { s: index, title, chars: text.length, h: 'h', start: 0, end: text.length, words: 4_000 },
  };
}

const parts = [section(0, 'One'), section(1, 'Two'), section(2, 'Three'), section(3, 'Four'), section(4, 'Five')];
const read = {
  key: 'k1',
  book: { kind: 'epub', languages: [], sections: parts.map((part) => part.source) },
  sections: parts.map((part) => part.story),
};
const cached = { outcome: 'ready', sections: read.sections };
const at = new Date('2026-12-22T10:00:00Z');
const usage = { input: 1, output: 1, cost: 0.001 };

describe('HowItEndsService', () => {
  let service: HowItEndsService;
  const repository = {
    find: vi.fn(),
    linkedBookIds: vi.fn(),
    files: vi.fn(),
    latestSpot: vi.fn(),
    start: vi.fn(),
    progress: vi.fn(),
    finish: vi.fn(),
    failStale: vi.fn(),
    costHistory: vi.fn(),
  };
  const books = { verifyBookAccess: vi.fn() };
  const texts = { file: vi.fn(), cached: vi.fn(), current: vi.fn(), read: vi.fn() };
  const ai = { resolveSlot: vi.fn(), complete: vi.fn() };
  const aiSettings = { isFeatureEnabled: vi.fn() };

  const notesCalls = () => ai.complete.mock.calls.map(([request]) => request).filter((request) => !request.schema);
  const endingCalls = () => ai.complete.mock.calls.map(([request]) => request).filter((request) => request.schema);

  /** Answers the notes with `notes`, and the summary with a good one. */
  function answer(notes: (text: string) => object = () => ({ text: 'Nick finds the diary.', finish: 'stop' })) {
    ai.complete.mockImplementation((request: { schema?: object; user: string }) =>
      Promise.resolve(
        request.schema
          ? { json: { ending: 'Amy did it.', story: ['Nick looks.', 'Amy returns.'] }, text: '', finish: 'stop', model: 'careful-model', usage }
          : { model: 'fast-model', usage, ...notes(request.user) },
      ),
    );
  }

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.find.mockResolvedValue(null);
    repository.costHistory.mockResolvedValue({ summaries: 0, stretches: 0, costMicros: 0 });
    repository.linkedBookIds.mockResolvedValue([]);
    repository.files.mockResolvedValue([
      { id: 3, bookId: 1, format: 'm4b', role: 'content' },
      { id: 4, bookId: 1, format: 'epub', role: 'content' },
    ]);
    repository.latestSpot.mockResolvedValue({ fileId: null, percentage: 50, cfi: null, at });
    repository.start.mockImplementation((row: object) => Promise.resolve({ ...row, state: 'running', story: [], done: 0, missed: 0 }));
    texts.file.mockImplementation((id: number) => Promise.resolve({ id, format: 'epub' }));
    texts.cached.mockResolvedValue(cached);
    texts.current.mockResolvedValue(cached);
    texts.read.mockResolvedValue(read);
    ai.resolveSlot.mockImplementation((slot: string) => Promise.resolve({ slot, connectionId: 1, model: slot }));
    aiSettings.isFeatureEnabled.mockResolvedValue(true);
    answer();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HowItEndsService,
        { provide: HowItEndsRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: StoryTextService, useValue: texts },
        { provide: AiClient, useValue: ai },
        { provide: AiSettingsService, useValue: aiSettings },
      ],
    }).compile();
    service = moduleRef.get(HowItEndsService);
  });

  it('reads only from the chapter the listener stopped in, and keeps the ending', async () => {
    const started = await service.write(1, undefined, user);
    expect(started).toMatchObject({ state: 'running', from: 2, progress: 0.5 });
    await service.idle();

    const sent = notesCalls()
      .map((request) => request.user)
      .join('\n');
    expect(sent).toContain('[Chapter: Three]');
    expect(sent).toContain('[Chapter: Five]');
    expect(sent).not.toContain('[Chapter: Two]');
    expect(notesCalls()[0]).toMatchObject({ feature: 'story-guides', slot: 'fast', userId: 7 });
    expect(endingCalls()[0]).toMatchObject({ slot: 'careful', userId: 7 });
    expect(repository.finish).toHaveBeenCalledWith(7, 1, {
      state: 'ready',
      ending: 'Amy did it.',
      story: ['Nick looks.', 'Amy returns.'],
      done: notesCalls().length,
      missed: 0,
      error: null,
      model: 'careful',
      costMicros: 1_000 * (notesCalls().length + 1),
    });
  });

  it('works out the cost without writing anything', async () => {
    const prices: Record<string, object> = { fast: { input: 0.2, output: 0.8 }, careful: { input: 1, output: 5 } };
    ai.resolveSlot.mockImplementation((slot: string) => Promise.resolve({ slot, connectionId: 1, model: slot, prices: prices[slot] }));
    const all = await service.estimate(1, undefined, user);
    const last = await service.estimate(1, 4, user);
    expect(all.from).toBe(2);
    expect(last.from).toBe(4);
    expect(last.cost).toBeGreaterThan(0.015);
    expect(all.cost).toBeGreaterThan(last.cost!);
    expect(all.cost).toBeLessThan(0.05);
    expect(repository.costHistory).toHaveBeenCalledWith('careful');
    expect(ai.complete).not.toHaveBeenCalled();
    expect(repository.start).not.toHaveBeenCalled();
  });

  it('prices the fast model alone when there is no careful one', async () => {
    ai.resolveSlot.mockImplementation((slot: string) =>
      slot === 'careful'
        ? Promise.reject(new AiError('slot-empty', 'none'))
        : Promise.resolve({ slot, connectionId: 1, model: slot, prices: { input: 1, output: 1 } }),
    );
    await expect(service.estimate(1, undefined, user)).resolves.toMatchObject({ from: 2, cost: expect.any(Number) });
    expect(repository.costHistory).toHaveBeenCalledWith('fast');
    await expect(service.estimate(1, undefined, reader)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('starts from the chapter that was asked for', async () => {
    await service.write(1, 4, user);
    expect(repository.start).toHaveBeenCalledWith({ userId: 7, bookId: 1, fromSection: 4, total: 1 });
    await expect(service.write(1, 40, user)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('starts at the beginning for a book with no position', async () => {
    repository.latestSpot.mockResolvedValue(null);
    await service.write(1, undefined, user);
    expect(repository.start).toHaveBeenCalledWith(expect.objectContaining({ fromSection: 0 }));
  });

  it('reads a linked ebook the listener can see', async () => {
    repository.linkedBookIds.mockResolvedValue([2, 9]);
    repository.files.mockResolvedValue([
      { id: 3, bookId: 1, format: 'm4b', role: 'content' },
      { id: 6, bookId: 2, format: 'epub', role: 'content' },
    ]);
    books.verifyBookAccess.mockImplementation((id: number) => (id === 9 ? Promise.reject(new NotFoundException()) : Promise.resolve()));
    await service.write(1, undefined, user);
    expect(repository.files).toHaveBeenCalledWith([1, 2]);
    expect(texts.read).toHaveBeenCalledWith({ id: 6, format: 'epub' });
  });

  it('refuses without the permission, without an ebook, and with the feature off', async () => {
    await expect(service.write(1, undefined, reader)).rejects.toBeInstanceOf(ForbiddenException);
    aiSettings.isFeatureEnabled.mockResolvedValue(false);
    await expect(service.write(1, undefined, user)).rejects.toBeInstanceOf(ForbiddenException);
    repository.files.mockResolvedValue([{ id: 3, bookId: 1, format: 'm4b', role: 'content' }]);
    await expect(service.write(1, undefined, user)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.start).not.toHaveBeenCalled();
  });

  it('says so when no model is chosen or the ebook cannot be read', async () => {
    texts.read.mockRejectedValue(new Error('bad zip'));
    await expect(service.write(1, undefined, user)).rejects.toBeInstanceOf(UnprocessableEntityException);
    ai.resolveSlot.mockRejectedValue(new AiError('slot-empty', 'None'));
    await expect(service.write(1, undefined, user)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not start a second one while one is being written', async () => {
    repository.start.mockResolvedValue(null);
    repository.find.mockResolvedValue({ state: 'running', fromSection: 2, story: [], done: 1, total: 2, missed: 0 });
    expect(await service.write(1, undefined, user)).toMatchObject({ state: 'running', done: 1 });
    await service.idle();
    expect(ai.complete).not.toHaveBeenCalled();
  });

  it('fails when the model will not read the last stretch, since that is the ending', async () => {
    answer((text) => (text.includes('[Chapter: Five]') ? { text: '', finish: 'refused' } : { text: 'Notes.', finish: 'stop' }));
    await service.write(1, 0, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith(
      7,
      1,
      expect.objectContaining({ state: 'failed', error: expect.stringContaining('would not read') }),
    );
    expect(endingCalls()).toHaveLength(0);
  });

  it('keeps going past one stretch the model would not read, and counts it', async () => {
    const many = Array.from({ length: 10 }, (_, i) => section(i, `C${i}`, 30_000));
    texts.read.mockResolvedValue({
      ...read,
      book: { ...read.book, sections: many.map((part) => part.source) },
      sections: many.map((part) => part.story),
    });
    answer((text) => (text.includes('Stretch 2 of') ? { text: '', finish: 'filtered' } : { text: 'Notes.', finish: 'stop' }));
    await service.write(1, 0, user);
    await service.idle();
    expect(endingCalls()[0].user).toContain('(This stretch is missing.)');
    expect(repository.finish).toHaveBeenCalledWith(7, 1, expect.objectContaining({ state: 'ready', missed: 1 }));
  });

  it('stops at once when the AI allowance runs out, and says why', async () => {
    ai.complete.mockRejectedValue(new AiError('budget', 'Your AI allowance for this month is used up.'));
    await service.write(1, 0, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith(
      7,
      1,
      expect.objectContaining({ state: 'failed', error: 'Your AI allowance for this month is used up.' }),
    );
  });

  it('does not show a provider’s own words', async () => {
    ai.complete.mockRejectedValue(new AiError('provider-down', 'http://internal:1234 refused'));
    await service.write(1, 0, user);
    await service.idle();
    expect(repository.finish).toHaveBeenCalledWith(
      7,
      1,
      expect.objectContaining({ state: 'failed', error: expect.not.stringContaining('internal') }),
    );
  });

  it('lets the fast model write the ending when the careful one declines or there is none', async () => {
    const good = { json: { ending: 'E.', story: ['S.'] }, text: '', finish: 'stop', model: 'fast-model', usage };
    ai.complete.mockImplementation((request: { schema?: object; slot: string }) =>
      Promise.resolve(
        !request.schema ? { text: 'N.', finish: 'stop', usage } : request.slot === 'careful' ? { finish: 'refused', text: '', usage } : good,
      ),
    );
    await service.write(1, 4, user);
    await service.idle();
    expect(endingCalls().map((request) => request.slot)).toEqual(['careful', 'fast']);

    ai.complete.mockClear();
    ai.resolveSlot.mockImplementation((slot: string) =>
      slot === 'careful' ? Promise.reject(new AiError('slot-empty', 'None')) : Promise.resolve({ slot, connectionId: 1, model: slot }),
    );
    await service.write(1, 4, user);
    await service.idle();
    expect(endingCalls().map((request) => request.slot)).toEqual(['fast']);
    expect(repository.finish).toHaveBeenLastCalledWith(7, 1, expect.objectContaining({ state: 'ready', model: 'fast' }));
  });

  describe('status', () => {
    it('lists the chapters and where the reader stopped', async () => {
      const status = await service.status(1, user);
      expect(status).toMatchObject({ state: 'none', hasEbook: true, canWrite: true, progress: 0.5, stoppedIn: 2, from: null, ending: null });
      expect(status.sections[0]).toEqual({ section: 0, title: 'One' });
    });

    it('gives a finished summary back to its reader', async () => {
      repository.find.mockResolvedValue({
        state: 'ready',
        fromSection: 2,
        ending: 'E.',
        story: ['S.'],
        done: 2,
        total: 2,
        missed: 0,
        error: null,
        finishedAt: at,
      });
      expect(await service.status(1, reader)).toMatchObject({
        state: 'ready',
        canWrite: false,
        from: 2,
        ending: 'E.',
        story: ['S.'],
        writtenAt: at.toISOString(),
      });
      expect(repository.find).toHaveBeenCalledWith(8, 1);
    });

    it('offers nothing without a readable ebook, but waits for one not read yet', async () => {
      texts.cached.mockResolvedValue({ outcome: 'unreadable', sections: [] });
      expect(await service.status(1, user)).toMatchObject({ hasEbook: false, canWrite: false });
      texts.cached.mockResolvedValue(null);
      expect(await service.status(1, user)).toMatchObject({ hasEbook: true, canWrite: true, sections: [], stoppedIn: null });
      repository.files.mockResolvedValue([]);
      expect(await service.status(1, user)).toMatchObject({ hasEbook: false, canWrite: false });
    });
  });
});

describe('stoppedAt', () => {
  it('uses the section of a position in the same ebook only', () => {
    const spot = { fileId: 4, percentage: 40, cfi: 'epubcfi(/6/14!/4/2/1:0)', at };
    expect(stoppedAt(spot, 4)).toEqual({ fraction: 0.4, section: 6, estimated: false });
    expect(stoppedAt(spot, 5)).toEqual({ fraction: 0.4, section: null, estimated: true });
  });
});
