import { randomUUID } from 'crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { and, eq, isNull } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { closeE2EContext, createE2EContext, seedLibrary, type E2EContext } from './e2e/app-harness';

const TIMEOUT = 120_000;
const E2E_ROOT = `/tmp/bookorbit-read-history-import-${randomUUID()}`;

const STORYGRAPH_HEADER =
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Star Rating,Review,Tags,Owned?';

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe('Read history import from StoryGraph and Audiobookshelf (e2e)', { timeout: TIMEOUT }, () => {
  let ctx: E2EContext;
  let adminUserId: number;
  let libraryId: number;
  let libraryFolderId: number;
  let sequence = 0;
  let abs: Server;
  let absUrl: string;
  let absProgress: unknown[] = [];
  let absItems: unknown[] = [];

  async function createBook(input: {
    title: string;
    author: string;
    isbn13?: string;
    audibleId?: string;
    audioTrackSeconds?: number[];
  }): Promise<{ bookId: number; fileId: number }> {
    sequence++;
    const [book] = await ctx.db
      .insert(schema.books)
      .values({ libraryId, libraryFolderId, folderPath: `rh-import-${sequence}` })
      .returning({ id: schema.books.id });
    await ctx.db
      .insert(schema.bookMetadata)
      .values({ bookId: book.id, title: input.title, isbn13: input.isbn13 ?? null, audibleId: input.audibleId ?? null });
    const [author] = await ctx.db
      .insert(schema.authors)
      .values({ name: `${input.author}` })
      .onConflictDoNothing()
      .returning({ id: schema.authors.id });
    const authorId =
      author?.id ?? (await ctx.db.select({ id: schema.authors.id }).from(schema.authors).where(eq(schema.authors.name, input.author)))[0]!.id;
    await ctx.db.insert(schema.bookAuthors).values({ bookId: book.id, authorId, displayOrder: 0 });

    const tracks = input.audioTrackSeconds ?? [null];
    const fileIds: number[] = [];
    for (const [index, duration] of tracks.entries()) {
      const audio = duration !== null;
      const name = `rh-import-${sequence}-${index}.${audio ? 'm4b' : 'epub'}`;
      const [file] = await ctx.db
        .insert(schema.bookFiles)
        .values({
          bookId: book.id,
          libraryFolderId,
          absolutePath: `${E2E_ROOT}/${name}`,
          relPath: name,
          ino: BigInt(500_000 + sequence * 10 + index),
          sizeBytes: 1024,
          format: audio ? 'm4b' : 'epub',
          role: 'content',
          durationSeconds: duration,
          sortOrder: index,
        })
        .returning({ id: schema.bookFiles.id });
      fileIds.push(file.id);
    }
    await ctx.db.update(schema.books).set({ primaryFileId: fileIds[0] }).where(eq(schema.books.id, book.id));
    return { bookId: book.id, fileId: fileIds[0]! };
  }

  async function status(bookId: number) {
    const [row] = await ctx.db
      .select()
      .from(schema.userBookStatus)
      .where(and(eq(schema.userBookStatus.userId, adminUserId), eq(schema.userBookStatus.bookId, bookId)));
    return row ?? null;
  }

  async function attempts(bookId: number) {
    return ctx.db
      .select()
      .from(schema.readingAttempts)
      .where(and(eq(schema.readingAttempts.userId, adminUserId), eq(schema.readingAttempts.bookId, bookId), isNull(schema.readingAttempts.deletedAt)))
      .orderBy(schema.readingAttempts.id);
  }

  async function rating(bookId: number) {
    const [row] = await ctx.db
      .select({ rating: schema.userBookRatings.rating, ratingExact: schema.userBookRatings.ratingExact })
      .from(schema.userBookRatings)
      .where(and(eq(schema.userBookRatings.userId, adminUserId), eq(schema.userBookRatings.bookId, bookId)));
    return row ? (row.ratingExact ?? row.rating) : null;
  }

  function post(url: string, payload: Record<string, unknown>) {
    return ctx.app.inject({ method: 'POST', url: `/api/v1/read-history-import/${url}`, headers: auth(ctx.adminToken), payload });
  }

  function absHandler(req: IncomingMessage, res: ServerResponse) {
    const send = (body: unknown, code = 200) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== 'Bearer abs-key') return send({ error: 'unauthorized' }, 401);
    if (req.url === '/status') return send({ app: 'audiobookshelf', isInit: true, serverVersion: '2.30.0' });
    if (req.url === '/api/authorize') return send({ user: { id: 'u1', username: 'hads', type: 'admin' } });
    if (req.url === '/api/users/u1') return send({ id: 'u1', username: 'hads', mediaProgress: absProgress, bookmarks: [] });
    if (req.url === '/api/items/batch/get') return send({ libraryItems: absItems });
    return send({ error: 'not found' }, 404);
  }

  beforeAll(async () => {
    ctx = await createE2EContext({ isolateAppData: true });
    const [admin] = await ctx.db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, 'scanner-e2e-admin')).limit(1);
    adminUserId = admin.id;
    const library = await seedLibrary(ctx.db, { rootPath: E2E_ROOT, mode: 'book_per_file', watch: false });
    libraryId = library.libraryId;
    libraryFolderId = library.libraryFolderId;
    await ctx.db.insert(schema.userLibraryAccess).values({ userId: adminUserId, libraryId, accessLevel: 'owner' }).onConflictDoNothing();
    abs = createServer(absHandler);
    await new Promise<void>((resolve) => abs.listen(0, '127.0.0.1', resolve));
    absUrl = `http://127.0.0.1:${(abs.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => abs?.close(resolve));
    await closeE2EContext(ctx);
  });

  it('imports StoryGraph reads, statuses and rounded ratings, and running it again changes nothing', async () => {
    const dune = await createBook({ title: 'Dune Import', author: 'Frank Herbert', isbn13: '9780441013593' });
    const dnf = await createBook({ title: 'Long Abandoned Book', author: 'Some Writer', isbn13: '9780000000002' });
    const fuzzy = await createBook({ title: 'Piranesi Import', author: 'Susanna Clarke' });
    const csv = [
      STORYGRAPH_HEADER,
      'Dune Import,Frank Herbert,,9780441013593,paperback,read,2020/01/01,2021/01/20,"2019/01/01-2019/02/01, 2021/01/02-2021/01/20",2,,,4.25,,,No',
      'Long Abandoned Book,Some Writer,,9780000000002,ebook,did-not-finish,2024/01/01,2024/04/09,2024/04/01-2024/04/09,0,,,1.5,,,No',
      'Piranesi Import,Susanna Clarke,,storygraph-uid,ebook,read,2024/01/01,2024/05/01,2024/04/20-2024/05/01,1,,,5,,,No',
    ].join('\n');

    const preview = await post('storygraph/preview', { csv });
    expect(preview.statusCode, preview.body).toBe(200);
    const rows = preview.json().rows as Array<{ key: string; localBookId: number; outcome: string }>;
    expect(rows.find((row) => row.localBookId === dune.bookId)?.outcome).toBe('will_update');
    expect(rows.find((row) => row.localBookId === fuzzy.bookId)?.outcome).toBe('needs_review');

    const applied = await post('storygraph/apply', { csv });
    expect(applied.statusCode, applied.body).toBe(200);
    expect(applied.json()).toMatchObject({ statusesApplied: 2, ratingsApplied: 2, failed: 0 });

    expect(await status(dune.bookId)).toMatchObject({ status: 'read' });
    expect((await attempts(dune.bookId)).map((row) => [row.startedOn, row.endedOn, row.outcome])).toEqual([
      ['2019-01-01', '2019-02-01', 'completed'],
      ['2021-01-02', '2021-01-20', 'completed'],
    ]);
    expect(await rating(dune.bookId)).toBe(4.25);
    expect(await status(dnf.bookId)).toMatchObject({ status: 'abandoned' });
    expect(await rating(dnf.bookId)).toBe(1.5);
    expect(await status(fuzzy.bookId)).toBeNull();

    const again = await post('storygraph/apply', { csv });
    expect(again.json()).toMatchObject({ statusesApplied: 0, ratingsApplied: 0 });
    expect(await attempts(dune.bookId)).toHaveLength(2);
  });

  it('lets a finished Audiobookshelf read win over an unfinished status and seeds a listening position', async () => {
    const finishedLater = await createBook({ title: 'Was Abandoned', author: 'Other Writer', isbn13: '9780000000019' });
    await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/books/${finishedLater.bookId}/status`,
      headers: auth(ctx.adminToken),
      payload: { status: 'abandoned' },
    });
    const listening = await createBook({ title: 'Long Listen', author: 'Narrated Writer', audibleId: 'B00TESTASN', audioTrackSeconds: [600, 600] });
    absItems = [
      {
        id: 'li_done',
        mediaType: 'book',
        media: { id: 'b_done', duration: 100, metadata: { title: 'Was Abandoned', authorName: 'Other Writer', isbn: '9780000000019' } },
      },
      {
        id: 'li_listen',
        mediaType: 'book',
        media: { id: 'b_listen', duration: 1200, metadata: { title: 'Long Listen', authorName: 'Narrated Writer', asin: 'B00TESTASN' } },
      },
    ];
    absProgress = [
      {
        userId: 'u1',
        mediaItemId: 'b_done',
        mediaItemType: 'book',
        libraryItemId: 'li_done',
        duration: 100,
        currentTime: 100,
        progress: 1,
        isFinished: true,
        startedAt: Date.UTC(2025, 2, 1, 12),
        finishedAt: Date.UTC(2025, 2, 8, 12),
      },
      {
        userId: 'u1',
        mediaItemId: 'b_listen',
        mediaItemType: 'book',
        libraryItemId: 'li_listen',
        duration: 1200,
        currentTime: 900,
        progress: 0.75,
        isFinished: false,
        startedAt: Date.UTC(2025, 3, 1, 12),
      },
    ];

    const wrongKey = await post('audiobookshelf/preview', { serverUrl: absUrl, apiKey: 'nope' });
    expect(wrongKey.statusCode).toBeGreaterThanOrEqual(400);

    const applied = await post('audiobookshelf/apply', { serverUrl: absUrl, apiKey: 'abs-key' });
    expect(applied.statusCode, applied.body).toBe(200);
    expect(applied.json()).toMatchObject({ statusesApplied: 2, progressApplied: 1, failed: 0 });

    expect(await status(finishedLater.bookId)).toMatchObject({ status: 'read' });
    expect((await attempts(finishedLater.bookId)).some((row) => row.outcome === 'completed' && row.endedOn === '2025-03-08')).toBe(true);
    expect(await status(listening.bookId)).toMatchObject({ status: 'reading' });

    const [position] = await ctx.db
      .select()
      .from(schema.audiobookProgress)
      .where(and(eq(schema.audiobookProgress.userId, adminUserId), eq(schema.audiobookProgress.bookId, listening.bookId)));
    expect(position).toMatchObject({ positionSeconds: 300, percentage: 75 });
    const [secondTrack] = await ctx.db
      .select({ id: schema.bookFiles.id })
      .from(schema.bookFiles)
      .where(and(eq(schema.bookFiles.bookId, listening.bookId), eq(schema.bookFiles.sortOrder, 1)));
    expect(position?.currentFileId).toBe(secondTrack?.id);
  });
});
