import { Logger } from '@nestjs/common';

import { BookDockExtrasService } from './book-dock-extras.service';

function makeService() {
  const explicitContent = { setFromBookDock: vi.fn().mockResolvedValue(undefined) };
  const ageGroups = { setFromBookDock: vi.fn().mockResolvedValue(undefined) };
  const books = { setPersonalRatingFromBookDock: vi.fn().mockResolvedValue(undefined) };
  const customMetadata = {
    getBookValues: vi.fn().mockResolvedValue([
      { fieldId: 1, value: null },
      { fieldId: 2, value: 'Already set' },
    ]),
    updateBookValues: vi.fn().mockResolvedValue(undefined),
  };
  const locks = {
    getLockedFields: vi.fn().mockResolvedValue(['publisher']),
    replaceLockedFields: vi.fn().mockResolvedValue(undefined),
  };
  const service = new BookDockExtrasService(explicitContent as never, ageGroups as never, books as never, customMetadata as never, locks as never);
  return { service, explicitContent, ageGroups, books, customMetadata, locks };
}

const SELECTED = {
  title: 'Dune',
  explicit: true,
  ageGroupId: 4,
  rating: 5,
  ratingUserId: 7,
  customMetadata: [
    { fieldId: 1, value: 'Signed' },
    { fieldId: 2, value: 'Replaced?' },
    { fieldId: 3, value: 'Other library' },
    { fieldId: 4, value: '' },
  ],
  lockedFields: ['title'],
};

describe('BookDockExtrasService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives a new book everything set in the Book Dock', async () => {
    const { service, explicitContent, ageGroups, books, customMetadata, locks } = makeService();

    await service.apply(10, 2, SELECTED, false);

    expect(explicitContent.setFromBookDock).toHaveBeenCalledWith(10, true);
    expect(ageGroups.setFromBookDock).toHaveBeenCalledWith(10, 4, false);
    expect(books.setPersonalRatingFromBookDock).toHaveBeenCalledWith(10, 5, 7, false);
    expect(customMetadata.updateBookValues).toHaveBeenCalledWith(10, 2, [
      { fieldId: 1, value: 'Signed' },
      { fieldId: 2, value: 'Replaced?' },
    ]);
    expect(locks.getLockedFields).not.toHaveBeenCalled();
    expect(locks.replaceLockedFields).toHaveBeenCalledWith(10, ['title']);
  });

  it('only fills gaps on a book the file joins, and adds its locks to the book', async () => {
    const { service, ageGroups, books, customMetadata, locks } = makeService();

    await service.apply(10, 2, SELECTED, true);

    expect(ageGroups.setFromBookDock).toHaveBeenCalledWith(10, 4, true);
    expect(books.setPersonalRatingFromBookDock).toHaveBeenCalledWith(10, 5, 7, true);
    expect(customMetadata.updateBookValues).toHaveBeenCalledWith(10, 2, [{ fieldId: 1, value: 'Signed' }]);
    expect(locks.replaceLockedFields).toHaveBeenCalledWith(10, ['publisher', 'title']);
  });

  it('marks a book not explicit only when it is new and the filer may edit its metadata', async () => {
    const { service, explicitContent } = makeService();

    await service.apply(10, 2, { explicit: false }, true);
    expect(explicitContent.setFromBookDock).not.toHaveBeenCalled();

    await service.apply(11, 2, { explicit: false }, false);
    expect(explicitContent.setFromBookDock).not.toHaveBeenCalled();

    await service.apply(12, 2, { explicit: false }, false, true);
    expect(explicitContent.setFromBookDock).toHaveBeenCalledWith(12, false);
  });

  it('skips a rating with no owner, and does nothing without extras', async () => {
    const { service, books, explicitContent, locks } = makeService();

    await service.apply(10, 2, { title: 'Dune', rating: 4 }, false);
    await service.apply(10, 2, { title: 'Dune' }, false);
    await service.apply(10, 2, null, false);

    expect(books.setPersonalRatingFromBookDock).not.toHaveBeenCalled();
    expect(explicitContent.setFromBookDock).not.toHaveBeenCalled();
    expect(locks.replaceLockedFields).not.toHaveBeenCalled();
  });

  it('carries on past a step that fails', async () => {
    const { service, ageGroups, locks } = makeService();
    ageGroups.setFromBookDock.mockRejectedValueOnce(new Error('Age group not found'));

    await expect(service.apply(10, 2, SELECTED, false)).resolves.toBeUndefined();

    expect(Logger.prototype.warn).toHaveBeenCalledWith(expect.stringContaining('step=age_group'));
    expect(locks.replaceLockedFields).toHaveBeenCalled();
  });
});
