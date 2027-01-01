import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StorygraphLinksService } from './storygraph-links.service';

const repository = { count: vi.fn(), find: vi.fn(), confirm: vi.fn() };
const pendingLinks = { forBooks: vi.fn() };
const libraries = { findAccessibleLibraryIds: vi.fn() };
const filters = { genres: [] };
const user = { id: 7, isSuperuser: false, contentFilters: filters } as any;

function makeService() {
  return new StorygraphLinksService(repository as any, pendingLinks as any, libraries as any);
}

describe('StorygraphLinksService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    libraries.findAccessibleLibraryIds.mockResolvedValue([3]);
    repository.count.mockResolvedValue({ review: 30, linked: 4136 });
    repository.find.mockResolvedValue([{ bookId: 1 }, { bookId: 2 }]);
    pendingLinks.forBooks.mockResolvedValue(new Map([[2, { storygraphBookId: 'sg-9', status: 'waiting', savedAt: 'then' }]]));
  });

  it('gives one page of the books the person can reach, with the links still waiting', async () => {
    const result = await makeService().list(user, { view: 'linked', page: 3, q: ' moon ' });
    const scope = { accessibleLibraryIds: [3], contentFilters: filters };
    expect(repository.count).toHaveBeenCalledWith(7, scope, 'moon');
    expect(repository.find).toHaveBeenCalledWith(7, scope, 'linked', 'moon', 25, 50);
    expect(result).toMatchObject({ page: 3, pageSize: 25, counts: { review: 30, linked: 4136 } });
    expect(result.items.map((item) => item.pendingLink?.status ?? null)).toEqual([null, 'waiting']);
  });

  it('falls back to the last page when the one asked for has emptied', async () => {
    const result = await makeService().list(user, { view: 'review', page: 9, q: '  ' });
    expect(repository.find).toHaveBeenCalledWith(7, expect.anything(), 'review', undefined, 25, 25);
    expect(result.page).toBe(2);
  });

  it('starts at page one of an empty list', async () => {
    repository.count.mockResolvedValue({ review: 0, linked: 0 });
    expect((await makeService().list(user, { view: 'review' })).page).toBe(1);
  });

  it('refuses to confirm a guess that was replaced meanwhile', async () => {
    repository.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(makeService().confirm(7, 1, 'sg-1')).resolves.toBeUndefined();
    await expect(makeService().confirm(7, 1, 'sg-1')).rejects.toBeInstanceOf(ConflictException);
  });
});
