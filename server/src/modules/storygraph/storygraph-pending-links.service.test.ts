import { StorygraphPendingLinksService } from './storygraph-pending-links.service';

const ID = '356afb88-b83e-464f-bbbb-889032831982';

function makeService() {
  const repository = {
    savePendingLink: vi.fn().mockResolvedValue(undefined),
    findPendingLinks: vi.fn().mockResolvedValue([]),
  };
  const access = { noteSignedOut: vi.fn().mockResolvedValue(undefined) };
  return { service: new StorygraphPendingLinksService(repository as never, access as never), repository, access };
}

describe('StorygraphPendingLinksService', () => {
  it.each([ID, `https://app.thestorygraph.com/books/${ID}`, ` https://app.thestorygraph.com/books/${ID}/editions?page=2 `])(
    'keeps the book id from %s',
    async (input) => {
      const { service, repository, access } = makeService();
      expect(await service.save(7, 4, input, 'unavailable')).toBe(true);
      expect(repository.savePendingLink).toHaveBeenCalledWith(7, 4, ID);
      expect(access.noteSignedOut).not.toHaveBeenCalled();
    },
  );

  it.each(['9781234567890', 'https://www.goodreads.com/book/show/1', ''])('does not keep "%s", which can never go through', async (input) => {
    const { service, repository } = makeService();
    expect(await service.save(7, 4, input, 'unavailable')).toBe(false);
    expect(repository.savePendingLink).not.toHaveBeenCalled();
  });

  it('notes that the sign-in ended, so nothing is tried before fresh cookies', async () => {
    const { service, access } = makeService();
    expect(await service.save(7, 4, ID, 'session_expired')).toBe(true);
    expect(access.noteSignedOut).toHaveBeenCalledWith(7);
  });
});
