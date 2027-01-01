import { Permission, type StorygraphLinksPage } from '@bookorbit/types';
import { eq } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { StorygraphRepository } from '../src/modules/storygraph/storygraph.repository';
import {
  authHeader,
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createLibraryWithFolder,
  createUserAndLogin,
  grantLibraryAccess,
  type AuthorizationMatrixE2EContext,
} from './e2e/authorization-matrix/authorization-matrix-harness';

describe('StoryGraph links list (e2e)', { timeout: 60_000 }, () => {
  let ctx: AuthorizationMatrixE2EContext;

  beforeAll(async () => {
    ctx = await createAuthorizationMatrixE2EContext();
  });
  afterAll(() => closeAuthorizationMatrixE2EContext(ctx));

  async function addBook(library: { libraryId: number; libraryFolderId: number }, title: string, author?: string): Promise<number> {
    const [book] = await ctx.db
      .insert(schema.books)
      .values({ libraryId: library.libraryId, libraryFolderId: library.libraryFolderId, folderPath: `/links/${library.libraryId}/${title}` })
      .returning();
    await ctx.db.insert(schema.bookMetadata).values({ bookId: book!.id, title });
    if (author) {
      const [row] = await ctx.db.insert(schema.authors).values({ name: author }).returning();
      await ctx.db.insert(schema.bookAuthors).values({ bookId: book!.id, authorId: row!.id, displayOrder: 0 });
    }
    return book!.id;
  }

  async function list(token: string, query: string): Promise<StorygraphLinksPage> {
    const response = await ctx.app.inject({ method: 'GET', url: `/api/v1/storygraph/links?${query}`, headers: authHeader(token) });
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  }

  it('splits every reachable book into those that need a look and the settled ones', async () => {
    const library = await createLibraryWithFolder(ctx);
    const closed = await createLibraryWithFolder(ctx);
    const reader = await createUserAndLogin(ctx, { permissions: [Permission.StorygraphSync] });
    const other = await createUserAndLogin(ctx, { permissions: [Permission.StorygraphSync] });
    await grantLibraryAccess(ctx, reader.userId, library.libraryId);
    await grantLibraryAccess(ctx, other.userId, library.libraryId);

    const userId = reader.userId;
    const isbn = await addBook(library, 'Álbum by ISBN', 'Zoë 100% Real');
    const saved = await addBook(library, 'Before the record was kept');
    const guess = await addBook(library, 'A guess');
    const missing = await addBook(library, 'Zero results');
    const waiting = await addBook(library, 'Waiting');
    const reading = await addBook(library, 'Reading, never looked up');
    await addBook(library, 'Unread, never looked up');
    const hidden = await addBook(closed, 'In a closed library');

    await ctx.db.insert(schema.storygraphUserSettings).values({ userId, sessionCookie: 'a', rememberToken: 'b' });
    await ctx.db.insert(schema.storygraphBookState).values([
      { userId, bookId: isbn, storygraphBookId: 'sg-isbn', matchMethod: 'isbn' },
      { userId, bookId: saved, storygraphBookId: 'sg-saved', matchMethod: null },
      { userId, bookId: guess, storygraphBookId: 'sg-guess', matchMethod: 'title' },
      { userId, bookId: missing, matchError: 'no_match' },
      { userId, bookId: waiting, storygraphBookId: 'sg-old', matchMethod: 'isbn' },
      { userId, bookId: hidden, storygraphBookId: 'sg-hidden', matchMethod: 'title' },
    ]);
    await ctx.db.insert(schema.storygraphPendingLinks).values({ userId, bookId: waiting, storygraphBookId: 'sg-new' });
    await ctx.db.insert(schema.userBookStatus).values({ userId, bookId: reading, status: 'reading' });

    const review = await list(reader.accessToken, 'view=review');
    expect(review.counts).toEqual({ review: 4, linked: 2 });
    expect(review.items.map((item) => item.bookId)).toEqual([reading, waiting, missing, guess]);
    expect(review.items[1]!.pendingLink).toMatchObject({ storygraphBookId: 'sg-new', status: 'waiting' });

    const linked = await list(reader.accessToken, 'view=linked&page=40');
    expect(linked.page).toBe(1);
    expect(linked.items.map((item) => item.bookId).sort()).toEqual([isbn, saved].sort());

    expect((await list(reader.accessToken, `view=linked&q=${encodeURIComponent('album')}`)).items.map((item) => item.bookId)).toEqual([isbn]);
    expect((await list(reader.accessToken, `view=review&q=${encodeURIComponent('zoe 100%')}`)).counts).toEqual({ review: 0, linked: 1 });
    expect((await list(other.accessToken, 'view=review')).counts).toEqual({ review: 0, linked: 0 });
    const refused = await ctx.app.inject({ method: 'GET', url: '/api/v1/storygraph/links?view=all', headers: authHeader(reader.accessToken) });
    expect(refused.statusCode).toBe(400);

    const confirm = (token: string, bookId: number, storygraphBookId: string) =>
      ctx.app
        .inject({
          method: 'POST',
          url: `/api/v1/storygraph/links/${bookId}/confirm`,
          headers: authHeader(token),
          payload: { storygraphBookId },
        })
        .then((response) => response.statusCode);
    expect(await confirm(reader.accessToken, guess, 'sg-older-guess')).toBe(409);
    expect(await confirm(other.accessToken, guess, 'sg-guess')).toBe(409);
    expect([403, 404]).toContain(await confirm(reader.accessToken, hidden, 'sg-hidden'));
    expect(await confirm(reader.accessToken, guess, 'sg-guess')).toBe(204);
    expect((await list(reader.accessToken, 'view=review')).counts).toEqual({ review: 3, linked: 3 });

    // A later sync saves the match again without saying how it was found.
    await ctx.app.get(StorygraphRepository).upsertBookState({ userId, bookId: guess, storygraphBookId: 'sg-guess', matchMethod: undefined });
    const [row] = await ctx.db.select().from(schema.storygraphBookState).where(eq(schema.storygraphBookState.bookId, guess));
    expect(row!.matchMethod).toBe('manual');
  });
});
