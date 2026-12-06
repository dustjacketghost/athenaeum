import { ForbiddenException, NotFoundException } from '@nestjs/common';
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

describe('StoryRecapService', () => {
  let service: StoryRecapService;
  const repository = { seriesOf: vi.fn(), guideSources: vi.fn(), recaps: vi.fn(), saveRecap: vi.fn(), title: vi.fn() };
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
        { bookId: 11, title: 'Book 11', seriesIndex: '1', hasGuide: false, recap: null },
        {
          bookId: 22,
          title: 'Book 22',
          seriesIndex: '2',
          hasGuide: true,
          recap: { text: 'Recap', writtenAt: '2026-01-01T00:00:00.000Z', outdated: true },
        },
      ]);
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
