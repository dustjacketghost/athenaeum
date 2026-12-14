import { describe, expect, it, vi } from 'vitest';

import type { UpcomingRequestRow } from './upcoming-requests.repository';
import { comingTuesday, groupUpcomingRequests, UpcomingRequestsService } from './upcoming-requests.service';

function row(overrides: Partial<UpcomingRequestRow>): UpcomingRequestRow {
  return {
    id: 1,
    companionRequestId: null,
    mediaKind: 'ebook',
    status: 'approved',
    title: 'The Book',
    authors: ['An Author'],
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    ...overrides,
  };
}

function makeService(rows: UpcomingRequestRow[] = [], total = rows.length, otherHalves: UpcomingRequestRow[] = []) {
  const repo = {
    findOutOn: vi.fn().mockResolvedValue({ rows, total }),
    findOutOnByIds: vi.fn().mockResolvedValue(otherHalves),
  };
  return { service: new UpcomingRequestsService(repo as never), repo };
}

const reader = { id: 3, isSuperuser: false, permissions: ['book_request_access'] } as never;

describe('UpcomingRequestsService.outTuesday', () => {
  it('lists the reader’s requests out on the coming Tuesday', async () => {
    const { service, repo } = makeService([row({ id: 8, title: 'Out Soon' })], 1);

    const result = await service.outTuesday(reader, '2026-11-13');

    expect(repo.findOutOn).toHaveBeenCalledWith(3, '2026-11-17', 24);
    expect(result).toEqual({
      date: '2026-11-17',
      total: 1,
      items: [expect.objectContaining({ id: 8, title: 'Out Soon', formats: ['ebook'], available: false })],
    });
  });

  it('fetches the other half of a pair the row limit cut off', async () => {
    const { service, repo } = makeService(
      [row({ id: 5, mediaKind: 'audiobook', companionRequestId: 4, title: 'Alpha' }), row({ id: 9, title: 'Beta' })],
      2,
      [row({ id: 4, mediaKind: 'ebook', companionRequestId: 5, title: 'Zulu' })],
    );

    const result = await service.outTuesday(reader, '2026-11-13');

    expect(repo.findOutOnByIds).toHaveBeenCalledWith(3, '2026-11-17', [4]);
    expect(result?.items.map((item) => [item.id, item.formats])).toEqual([
      [4, ['ebook', 'audiobook']],
      [9, ['ebook']],
    ]);
  });

  it('gives no widget data to someone who cannot request books', async () => {
    const { service, repo } = makeService();
    await expect(service.outTuesday({ id: 3, isSuperuser: false, permissions: [] } as never, '2026-11-13')).resolves.toBeNull();
    expect(repo.findOutOn).not.toHaveBeenCalled();
  });

  it('lets a superuser see their own requests without the permission', async () => {
    const { service, repo } = makeService();
    await expect(service.outTuesday({ id: 1, isSuperuser: true, permissions: [] } as never, '2026-11-17')).resolves.toEqual({
      date: '2026-11-17',
      total: 0,
      items: [],
    });
    expect(repo.findOutOn).toHaveBeenCalledWith(1, '2026-11-17', 24);
  });

  it('shows at most twelve books', async () => {
    const rows = Array.from({ length: 20 }, (_, index) => row({ id: index + 1 }));
    const { service } = makeService(rows, 30);
    const result = await service.outTuesday(reader, '2026-11-13');
    expect(result?.items).toHaveLength(12);
    expect(result?.total).toBe(30);
  });
});

describe('groupUpcomingRequests', () => {
  it('folds both formats of a pair into one book, opened from the ebook', () => {
    const items = groupUpcomingRequests([
      row({ id: 5, mediaKind: 'audiobook', companionRequestId: 4, coverUrl: 'https://covers.example/a.jpg' }),
      row({ id: 4, mediaKind: 'ebook', companionRequestId: 5 }),
    ]);
    expect(items).toEqual([expect.objectContaining({ id: 4, formats: ['ebook', 'audiobook'], coverUrl: 'https://covers.example/a.jpg' })]);
  });

  it('keeps a half on its own when the other half comes out another day', () => {
    const items = groupUpcomingRequests([row({ id: 5, mediaKind: 'audiobook', companionRequestId: 4 })]);
    expect(items).toEqual([expect.objectContaining({ id: 5, formats: ['audiobook'] })]);
  });

  it('does not fold rows whose pair links disagree', () => {
    const items = groupUpcomingRequests([
      row({ id: 4, mediaKind: 'ebook', companionRequestId: 5 }),
      row({ id: 5, mediaKind: 'audiobook', companionRequestId: 9 }),
    ]);
    expect(items.map((item) => item.id)).toEqual([4, 5]);
  });

  it('marks a book in the library only when every format listed has arrived', () => {
    const [half] = groupUpcomingRequests([
      row({ id: 4, mediaKind: 'ebook', companionRequestId: 5, status: 'available' }),
      row({ id: 5, mediaKind: 'audiobook', companionRequestId: 4, status: 'downloading' }),
    ]);
    const [whole] = groupUpcomingRequests([row({ id: 6, status: 'available' })]);
    expect(half?.available).toBe(false);
    expect(whole?.available).toBe(true);
  });
});

describe('comingTuesday', () => {
  it('is today on a Tuesday and the next Tuesday otherwise', () => {
    expect(comingTuesday('2026-11-17')).toBe('2026-11-17');
    expect(comingTuesday('2026-11-18')).toBe('2026-11-24');
    expect(comingTuesday('2026-11-16')).toBe('2026-11-17');
    expect(comingTuesday('2026-12-30')).toBe('2027-01-05');
  });
});
