import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Permission, type BookCard } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiClient } from '../ai/ai-client.service';
import { AiError } from '../ai/ai-client.types';
import { BookService } from '../book/book.service';
import { SeriesService } from '../series/series.service';
import { StoryGuidesService } from '../story-guides/story-guides.service';
import { StoryRecapRepository, type GuideSource } from './story-recap.repository';
import { StoryRecapService, mayWriteRecaps } from './story-recap.service';

const user = { id: 7, active: true, isSuperuser: false, permissions: [Permission.LibraryGenerateStoryGuide] } as unknown as RequestUser;

function card(id: number, seriesIndex: string | null, extra: Partial<BookCard> = {}): BookCard {
  return {
    id,
    title: `Book ${id}`,
    seriesIndex,
    authors: [],
    files: [],
    seriesName: 'Roads',
    status: 'ready',
    coverAspectRatio: '2:3',
    ...extra,
  } as BookCard;
}

function source(forBookId: number, textKey: string, builtAt = new Date('2026-01-02'), sourceBookId = forBookId): GuideSource {
  return { forBookId, sourceBookId, fileId: forBookId * 10, textKey, builtAt };
}

const guide = {
  format: 1,
  sections: [],
  entities: [],
  ties: [],
  summaries: [{ through: { s: 1, end: true }, text: 'Mara leaves the farm.' }],
};

const castGuide = {
  ...guide,
  entities: [
    { key: 'mara', name: 'Mara', kind: 'character', names: [], joins: [], lines: [{ through: { s: 1, end: true }, text: 'A farmer' }], fixed: false },
    { key: 'joel', name: 'Joel', kind: 'character', names: [], joins: [], lines: [], fixed: false },
  ],
  ties: [
    {
      key: 'joel|parent_of|mara',
      a: 'joel',
      type: 'parent_of',
      b: 'mara',
      label: 'parent of',
      at: { s: 1, end: true },
      quotes: [],
      count: 1,
      fixed: false,
    },
  ],
};

function recapRow(textKey: string, cast: unknown = []) {
  return {
    textKey,
    guideBuiltAt: new Date('2026-01-02'),
    text: `Recap ${textKey}`,
    writtenAt: new Date('2026-01-03'),
    model: 'm',
    costMicros: 1,
    cast,
  };
}

describe('StoryRecapService', () => {
  let service: StoryRecapService;
  const repository = {
    seriesOf: vi.fn(),
    guideSources: vi.fn(),
    recaps: vi.fn(),
    saveRecap: vi.fn(),
    saveCast: vi.fn(),
    storySoFar: vi.fn(),
    saveStorySoFar: vi.fn(),
    title: vi.fn(),
  };
  const books = { verifyBookAccess: vi.fn() };
  const series = { findBooks: vi.fn() };
  const guides = { content: vi.fn() };
  const ai = { resolveSlot: vi.fn(), complete: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    books.verifyBookAccess.mockResolvedValue(undefined);
    repository.recaps.mockResolvedValue(new Map());
    repository.title.mockResolvedValue('The Long Road');
    const moduleRef = await Test.createTestingModule({
      providers: [
        StoryRecapService,
        { provide: StoryRecapRepository, useValue: repository },
        { provide: BookService, useValue: books },
        { provide: SeriesService, useValue: series },
        { provide: StoryGuidesService, useValue: guides },
        { provide: AiClient, useValue: ai },
      ],
    }).compile();
    service = moduleRef.get(StoryRecapService);
  });

  describe('seriesRecap', () => {
    it('lists the earlier books oldest first, one per place, preferring the copy with a guide', async () => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '3' }]);
      series.findBooks.mockResolvedValue({
        items: [card(11, '1'), card(12, '2'), card(22, '2'), card(13, '3'), card(14, '4')],
        total: 5,
      });
      repository.guideSources.mockResolvedValue([source(22, 'key-2')]);
      repository.recaps.mockResolvedValue(
        new Map([
          [
            'key-2',
            { textKey: 'key-2', guideBuiltAt: new Date('2026-01-01'), text: 'Recap', writtenAt: new Date('2026-01-01'), model: 'm', costMicros: 1 },
          ],
        ]),
      );

      const result = await service.seriesRecap(13, user);

      expect(repository.guideSources).toHaveBeenCalledWith([11, 12, 22]);
      expect(result.canWrite).toBe(true);
      expect(result.series).toHaveLength(1);
      expect(result.series[0]!.earlier).toEqual([
        { bookId: 11, title: 'Book 11', seriesIndex: '1', hasGuide: false, recap: null, cast: [] },
        {
          bookId: 22,
          title: 'Book 22',
          seriesIndex: '2',
          hasGuide: true,
          recap: { text: 'Recap', writtenAt: '2026-01-01T00:00:00.000Z', outdated: true },
          cast: [],
        },
      ]);
      expect(result.series[0]!.storySoFar).toBeNull();
      expect(repository.storySoFar).not.toHaveBeenCalled();
    });

    it('works out and keeps the cast of an older recap once', async () => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '2' }]);
      series.findBooks.mockResolvedValue({ items: [card(11, '1')], total: 1 });
      repository.guideSources.mockResolvedValue([source(11, 'key-1')]);
      repository.recaps.mockResolvedValue(new Map([['key-1', recapRow('key-1', null)]]));
      guides.content.mockResolvedValue({ kind: 'found', body: castGuide, etag: 'x' });

      const result = await service.seriesRecap(20, user);

      expect(repository.saveCast).toHaveBeenCalledWith('key-1', expect.arrayContaining([expect.objectContaining({ name: 'Mara' })]));
      expect(result.series[0]!.earlier[0]!.cast.map((member) => member.name)).toEqual(['Mara', 'Joel']);
    });

    it('finds the story so far and marks it outdated when a book recap changed', async () => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '3' }]);
      series.findBooks.mockResolvedValue({ items: [card(11, '1'), card(12, '2')], total: 2 });
      repository.guideSources.mockResolvedValue([source(11, 'key-1'), source(12, 'key-2')]);
      repository.recaps.mockResolvedValue(
        new Map([
          ['key-1', recapRow('key-1')],
          ['key-2', recapRow('key-2')],
        ]),
      );
      repository.storySoFar.mockResolvedValue({ sourceKey: 'old', bookCount: 2, text: 'So far', writtenAt: new Date('2026-01-04') });

      const result = await service.seriesRecap(13, user);

      expect(repository.storySoFar).toHaveBeenCalledWith(3, 12, expect.any(String));
      expect(result.series[0]!.storySoFar).toEqual({ text: 'So far', writtenAt: '2026-01-04T00:00:00.000Z', outdated: true, bookCount: 2 });
    });

    it('leaves out chapters and books with no place, and series where this book has no place', async () => {
      repository.seriesOf.mockResolvedValue([
        { seriesId: 3, seriesName: 'Roads', seriesIndex: '2' },
        { seriesId: 4, seriesName: 'Other', seriesIndex: null },
      ]);
      series.findBooks.mockResolvedValue({ items: [card(11, null), card(12, '1', { seriesUnit: 'chapter' }), card(13, '1')], total: 3 });
      repository.guideSources.mockResolvedValue([]);

      const result = await service.seriesRecap(20, user);

      expect(series.findBooks).toHaveBeenCalledTimes(1);
      expect(result.series[0]!.earlier.map((book) => book.bookId)).toEqual([13]);
    });

    it('skips a series the reader cannot open', async () => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '2' }]);
      series.findBooks.mockRejectedValue(new NotFoundException());
      repository.guideSources.mockResolvedValue([]);

      expect((await service.seriesRecap(20, user)).series).toEqual([]);
    });

    it('does not use a linked edition the reader cannot see', async () => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '2' }]);
      series.findBooks.mockResolvedValue({ items: [card(11, '1')], total: 1 });
      repository.guideSources.mockResolvedValue([source(11, 'key-1', new Date(), 99)]);
      books.verifyBookAccess.mockImplementation((id: number) => (id === 99 ? Promise.reject(new NotFoundException()) : Promise.resolve()));

      const result = await service.seriesRecap(20, user);

      expect(result.series[0]!.earlier[0]!.hasGuide).toBe(false);
    });
  });

  describe('writeRecap', () => {
    it('writes the recap with the careful model and keeps it', async () => {
      repository.guideSources.mockResolvedValue([source(11, 'key-1')]);
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '1' }]);
      guides.content.mockResolvedValue({ kind: 'found', body: guide, etag: 'x' });
      ai.resolveSlot.mockResolvedValue({ slot: 'careful', connectionId: 1, model: 'careful-model' });
      ai.complete.mockResolvedValue({
        text: '**Mara** left home.',
        usage: { input: 1, output: 1, cost: 0.002 },
        finish: 'stop',
        model: 'careful-model',
      });
      repository.saveRecap.mockImplementation((row) => Promise.resolve({ ...row, writtenAt: new Date('2026-01-03') }));

      const recap = await service.writeRecap(11, user);

      expect(ai.complete).toHaveBeenCalledWith(expect.objectContaining({ feature: 'story-guides', slot: 'careful', userId: 7 }));
      expect(ai.complete.mock.calls[0]![0].user).toContain('Series: Roads, book 1');
      expect(repository.saveRecap).toHaveBeenCalledWith(expect.objectContaining({ textKey: 'key-1', text: 'Mara left home.', costMicros: 2000 }));
      expect(recap).toEqual({ text: 'Mara left home.', writtenAt: '2026-01-03T00:00:00.000Z', outdated: false });
    });

    it('falls back to the fast model when no careful model is chosen', async () => {
      repository.guideSources.mockResolvedValue([source(11, 'key-1')]);
      repository.seriesOf.mockResolvedValue([]);
      guides.content.mockResolvedValue({ kind: 'found', body: guide, etag: 'x' });
      ai.resolveSlot
        .mockRejectedValueOnce(new AiError('slot-empty', 'empty'))
        .mockResolvedValueOnce({ slot: 'fast', connectionId: 1, model: 'fast-model' });
      ai.complete.mockResolvedValue({ text: 'Recap', usage: { input: 1, output: 1 }, finish: 'stop', model: 'fast-model' });
      repository.saveRecap.mockImplementation((row) => Promise.resolve({ ...row, writtenAt: new Date() }));

      await service.writeRecap(11, user);

      expect(ai.complete).toHaveBeenCalledWith(expect.objectContaining({ slot: 'fast', maxOutputTokens: 2000 }));
      expect(repository.saveRecap).toHaveBeenCalledWith(expect.objectContaining({ costMicros: null }));
    });

    it('answers not found for a book with no guide', async () => {
      repository.guideSources.mockResolvedValue([]);
      await expect(service.writeRecap(11, user)).rejects.toBeInstanceOf(NotFoundException);
      expect(ai.complete).not.toHaveBeenCalled();
    });

    it('turns a used-up budget into a forbidden answer', async () => {
      repository.guideSources.mockResolvedValue([source(11, 'key-1')]);
      repository.seriesOf.mockResolvedValue([]);
      guides.content.mockResolvedValue({ kind: 'found', body: guide, etag: 'x' });
      ai.resolveSlot.mockResolvedValue({ slot: 'careful', connectionId: 1, model: 'm' });
      ai.complete.mockRejectedValue(new AiError('budget', 'over'));

      await expect(service.writeRecap(11, user)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.saveRecap).not.toHaveBeenCalled();
    });
  });

  describe('writeStorySoFar', () => {
    beforeEach(() => {
      repository.seriesOf.mockResolvedValue([{ seriesId: 3, seriesName: 'Roads', seriesIndex: '4' }]);
      series.findBooks.mockResolvedValue({ items: [card(11, '1'), card(12, '2'), card(13, '3')], total: 3 });
      repository.guideSources.mockResolvedValue([source(11, 'key-1'), source(13, 'key-3')]);
      ai.resolveSlot.mockResolvedValue({ slot: 'careful', connectionId: 1, model: 'careful-model' });
    });

    it('writes from the book recaps in order and keeps it', async () => {
      repository.recaps.mockResolvedValue(
        new Map([
          ['key-1', recapRow('key-1')],
          ['key-3', recapRow('key-3')],
        ]),
      );
      ai.complete.mockResolvedValue({
        text: 'In Book 11, Mara left.',
        usage: { input: 1, output: 1, cost: 0.01 },
        finish: 'stop',
        model: 'careful-model',
      });
      repository.saveStorySoFar.mockImplementation((row) => Promise.resolve({ ...row, writtenAt: new Date('2026-01-05') }));

      const result = await service.writeStorySoFar(14, 3, user);

      const prompt: string = ai.complete.mock.calls[0]![0].user;
      expect(prompt.indexOf('Recap key-1')).toBeLessThan(prompt.indexOf('Book 2: Book 12'));
      expect(prompt).toContain('(No recap of this book');
      expect(repository.saveStorySoFar).toHaveBeenCalledWith(
        expect.objectContaining({ seriesId: 3, throughBookId: 13, bookCount: 2, costMicros: 10000 }),
      );
      expect(result).toEqual({ text: 'In Book 11, Mara left.', writtenAt: '2026-01-05T00:00:00.000Z', outdated: false, bookCount: 2 });
    });

    it('needs two book recaps', async () => {
      repository.recaps.mockResolvedValue(new Map([['key-1', recapRow('key-1')]]));
      await expect(service.writeStorySoFar(14, 3, user)).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(ai.complete).not.toHaveBeenCalled();
    });

    it('answers not found for a series the book is not in', async () => {
      await expect(service.writeStorySoFar(14, 9, user)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('webContent', () => {
    it('sends the guide of a linked edition', async () => {
      repository.guideSources.mockResolvedValue([source(11, 'key-1', new Date(), 40)]);
      guides.content.mockResolvedValue({ kind: 'found', body: guide, etag: 'x' });

      expect(await service.webContent(11, user)).toEqual({ bookId: 40, fileId: 110, guide });
      expect(books.verifyBookAccess).toHaveBeenCalledWith(40, user);
    });
  });

  it('lets only those who may build guides write recaps', () => {
    expect(mayWriteRecaps({ active: true, isSuperuser: false, permissions: [] })).toBe(false);
    expect(mayWriteRecaps({ active: true, isSuperuser: true, permissions: [] })).toBe(true);
    expect(mayWriteRecaps({ active: false, isSuperuser: true, permissions: [] })).toBe(false);
  });
});
