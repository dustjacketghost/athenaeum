import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { HardcoverRepository } from '../src/modules/hardcover/hardcover.repository';
import { closeE2EContext, createE2EContext, seedLibrary, type E2EContext } from './e2e/app-harness';

const TIMEOUT = 120_000;
const E2E_ROOT = `/tmp/bookorbit-rating-precision-${randomUUID()}`;

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe('Personal ratings in quarter and eighth steps (e2e)', { timeout: TIMEOUT }, () => {
  let ctx: E2EContext;
  let adminUserId: number;
  let libraryId: number;
  let libraryFolderId: number;
  let sequence = 0;

  async function createBook(title: string): Promise<number> {
    sequence++;
    const [book] = await ctx.db
      .insert(schema.books)
      .values({ libraryId, libraryFolderId, folderPath: `rating-${sequence}` })
      .returning({ id: schema.books.id });
    await ctx.db.insert(schema.bookMetadata).values({ bookId: book.id, title });
    const [file] = await ctx.db
      .insert(schema.bookFiles)
      .values({
        bookId: book.id,
        libraryFolderId,
        absolutePath: `${E2E_ROOT}/rating-${sequence}.epub`,
        relPath: `rating-${sequence}.epub`,
        ino: BigInt(700_000 + sequence),
        sizeBytes: 1024,
        format: 'epub',
        role: 'content',
      })
      .returning({ id: schema.bookFiles.id });
    await ctx.db.update(schema.books).set({ primaryFileId: file.id }).where(eq(schema.books.id, book.id));
    return book.id;
  }

  function rate(bookId: number, rating: number | null) {
    return ctx.app.inject({ method: 'PATCH', url: `/api/v1/books/${bookId}/personal-rating`, headers: auth(ctx.adminToken), payload: { rating } });
  }

  beforeAll(async () => {
    ctx = await createE2EContext({ isolateAppData: true });
    const [admin] = await ctx.db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, 'scanner-e2e-admin')).limit(1);
    adminUserId = admin.id;
    const library = await seedLibrary(ctx.db, { rootPath: E2E_ROOT, mode: 'book_per_file', watch: false });
    libraryId = library.libraryId;
    libraryFolderId = library.libraryFolderId;
    await ctx.db.insert(schema.userLibraryAccess).values({ userId: adminUserId, libraryId, accessLevel: 'owner' }).onConflictDoNothing();
  });

  afterAll(async () => {
    await closeE2EContext(ctx);
  });

  it('stores quarter and eighth steps, sorts and filters on the exact value, and sends Hardcover the nearest half', async () => {
    const quarter = await createBook('Quarter Up');
    const whole = await createBook('Whole Four');
    const below = await createBook('Three Quarters');
    const eighth = await createBook('Eighth Step');

    expect((await rate(quarter, 4.25)).json()).toMatchObject({ rating: 4, ratingExact: 4.25 });
    expect((await rate(whole, 4)).json()).toMatchObject({ rating: 4, ratingExact: null });
    expect((await rate(below, 3.75)).json()).toMatchObject({ rating: 4, ratingExact: 3.75 });
    expect((await rate(eighth, 4.125)).json()).toMatchObject({ rating: 4, ratingExact: 4.125 });
    expect((await rate(eighth, 4.2)).statusCode).toBe(400);

    const listing = await ctx.app.inject({
      method: 'POST',
      url: `/api/v1/libraries/${libraryId}/books`,
      headers: auth(ctx.adminToken),
      payload: {
        filter: { type: 'group', join: 'AND', rules: [{ type: 'rule', field: 'rating', operator: 'gte', value: 4 }] },
        sort: [{ field: 'rating', dir: 'desc' }],
        pagination: { page: 0, size: 50 },
      },
    });
    expect(listing.statusCode, listing.body).toBe(201);
    const items = (listing.json() as { items: Array<{ id: number }> }).items.map((item) => item.id);
    expect(items).toEqual([quarter, eighth, whole]);

    const hardcover = ctx.app.get(HardcoverRepository);
    const hardcoverRating = async (bookId: number) => (await hardcover.findBookSyncData(adminUserId, bookId))?.rating;
    expect(await hardcoverRating(quarter)).toBe(4.5);
    expect(await hardcoverRating(eighth)).toBe(4);
    expect(await hardcoverRating(whole)).toBe(4);
    expect(await hardcoverRating(below)).toBe(4);
  });
});
