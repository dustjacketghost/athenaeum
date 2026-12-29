/**
 * Giving up on a series over real HTTP and a real Postgres: which later books turn Not Interested,
 * what a book added afterwards gets, the New Releases follow, and taking it all back.
 */

import { randomUUID } from 'crypto';
import { hash } from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import type { ReadStatus, SeriesDropResult, SeriesDropUndoResult } from '@bookorbit/types';

import * as schema from '../src/db/schema';
import { nameKey } from '../src/modules/new-releases/release-merge';
import { NewReleasesRepository } from '../src/modules/new-releases/new-releases.repository';
import { SeriesDropService } from '../src/modules/series-drop/series-drop.service';
import { closeE2EContext, createE2EContext, seedLibrary, type E2EContext } from './e2e/app-harness';

const TIMEOUT = 120_000;
const E2E_ROOT = `/tmp/bookorbit-series-drop-${randomUUID()}`;

describe('Giving up on a series (e2e)', { timeout: TIMEOUT }, () => {
  let ctx: E2EContext;
  let libraryId: number;
  let libraryFolderId: number;
  let hiddenLibrary: { libraryId: number; libraryFolderId: number };
  let sequence = 0;
  let reader: { id: number; token: string };
  let other: { id: number; token: string };

  async function createUser(isSuperuser = false) {
    const username = `series-drop-${randomUUID()}`;
    const password = 'SeriesDrop123!';
    const [user] = await ctx.db
      .insert(schema.users)
      .values({
        username,
        name: 'Series Reader',
        passwordHash: await hash(password, 4),
        isDefaultPassword: false,
        provisioningMethod: 'local',
        isSuperuser,
      })
      .returning({ id: schema.users.id });
    await ctx.db.insert(schema.userLibraryAccess).values({ userId: user.id, libraryId, accessLevel: 'viewer' });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username, password } });
    return { id: user.id, token: (login.json() as { accessToken: string }).accessToken };
  }

  async function createSeries(kind: 'books' | 'periodical' = 'books') {
    const name = `Series ${++sequence}`;
    const [row] = await ctx.db
      .insert(schema.bookSeries)
      .values({ name, normalizedName: name.toLowerCase(), kind })
      .returning({ id: schema.bookSeries.id });
    return { id: row.id, name };
  }

  async function addBook(series: { id: number }, seriesIndex: string | null, options: { displayOrder?: number; hidden?: boolean } = {}) {
    const place = options.hidden ? hiddenLibrary : { libraryId, libraryFolderId };
    const [book] = await ctx.db
      .insert(schema.books)
      .values({ ...place, folderPath: `series-drop-${++sequence}` })
      .returning({ id: schema.books.id });
    await ctx.db.insert(schema.bookMetadata).values({ bookId: book.id, title: `Book ${sequence}` });
    await ctx.db
      .insert(schema.bookSeriesMemberships)
      .values({ bookId: book.id, seriesId: series.id, seriesIndex, displayOrder: options.displayOrder ?? 0 });
    return book.id;
  }

  async function call<T>(user: { token: string }, method: 'POST' | 'DELETE' | 'PATCH', url: string, payload?: Record<string, unknown>) {
    const response = await ctx.app.inject({ method, url: `/api/v1${url}`, headers: { authorization: `Bearer ${user.token}` }, payload });
    return { status: response.statusCode, body: (response.body ? response.json() : null) as T };
  }

  const setStatus = (user: { token: string }, bookId: number, status: ReadStatus) => call(user, 'PATCH', `/books/${bookId}/status`, { status });
  const drop = async (user: { token: string }, bookId: number) => (await call<SeriesDropResult>(user, 'POST', `/books/${bookId}/series-drop`)).body;
  const undo = async (user: { token: string }, bookId: number) =>
    (await call<SeriesDropUndoResult>(user, 'DELETE', `/books/${bookId}/series-drop`)).body;
  const sweep = () => ctx.app.get(SeriesDropService).sweep();

  async function statusOf(user: { id: number }, bookId: number): Promise<string> {
    const [row] = await ctx.db
      .select({ status: schema.userBookStatus.status })
      .from(schema.userBookStatus)
      .where(and(eq(schema.userBookStatus.userId, user.id), eq(schema.userBookStatus.bookId, bookId)));
    return row?.status ?? 'unread';
  }

  async function follow(user: { id: number }, name: string) {
    await ctx.db
      .insert(schema.releaseFollows)
      .values({ userId: user.id, kind: 'series', name, nameKey: nameKey(name), autoRequest: true, audibleAsins: ['B0TEST'] });
  }

  const followsOf = (user: { id: number }, name: string) =>
    ctx.db
      .select()
      .from(schema.releaseFollows)
      .where(and(eq(schema.releaseFollows.userId, user.id), eq(schema.releaseFollows.name, name)));

  beforeAll(async () => {
    ctx = await createE2EContext({ appDataPath: `${E2E_ROOT}/app-data` });
    ({ libraryId, libraryFolderId } = await seedLibrary(ctx.db, { mode: 'book_per_folder', rootPath: `${E2E_ROOT}/books` }));
    hiddenLibrary = await seedLibrary(ctx.db, { mode: 'book_per_folder', rootPath: `${E2E_ROOT}/hidden` });
    reader = await createUser();
    other = await createUser();
  }, TIMEOUT);

  afterAll(async () => {
    await closeE2EContext(ctx);
  }, TIMEOUT);

  it('gives up once on series an administrator abandoned earlier and did not go on with', async () => {
    const admin = await createUser(true);
    const abandonedSeries = async () => {
      const series = await createSeries();
      const [first, second] = [await addBook(series, '1'), await addBook(series, '2')];
      await setStatus(admin, first, 'abandoned');
      return { ...series, first, second };
    };
    const left = await abandonedSeries();
    await setStatus(reader, left.first, 'abandoned');
    await follow(admin, left.name);
    const resumed = await abandonedSeries();
    const fourth = await addBook(resumed, '4');
    await setStatus(admin, resumed.second, 'read');
    const wanted = await abandonedSeries();
    await setStatus(admin, wanted.second, 'want_to_read');

    await sweep();
    expect(await statusOf(admin, left.second)).toBe('not_interested');
    expect(await followsOf(admin, left.name)).toHaveLength(0);
    expect(await statusOf(admin, fourth)).toBe('unread');
    expect(await statusOf(admin, wanted.second)).toBe('want_to_read');
    expect(await statusOf(reader, left.second)).toBe('unread');

    const later = await abandonedSeries();
    await sweep();
    expect(await statusOf(admin, later.second)).toBe('unread');
    await undo(admin, left.first);
    expect(await statusOf(admin, left.second)).toBe('unread');
    expect(await followsOf(admin, left.name)).toHaveLength(1);
  });

  it('marks only unopened books after the abandoned one, for this reader', async () => {
    const series = await createSeries();
    const [first, second, copy, novella, third, tenth, finished, unnumbered] = [
      await addBook(series, '1'),
      await addBook(series, '2'),
      await addBook(series, '2'),
      await addBook(series, '2.5'),
      await addBook(series, '3'),
      await addBook(series, '10'),
      await addBook(series, '4'),
      await addBook(series, null),
    ];
    await setStatus(reader, third, 'want_to_read');
    await setStatus(reader, finished, 'read');
    await setStatus(reader, second, 'abandoned');

    const result = await drop(reader, second);
    expect(result).toEqual({ seriesName: series.name, markedBookIds: [novella, third, tenth], unfollowed: false });
    for (const id of [novella, third, tenth]) expect(await statusOf(reader, id)).toBe('not_interested');
    for (const id of [first, copy, unnumbered]) expect(await statusOf(reader, id)).toBe('unread');
    expect(await statusOf(reader, finished)).toBe('read');
    expect(await statusOf(other, third)).toBe('unread');
    expect((await drop(reader, second)).markedBookIds).toEqual([]);

    await setStatus(reader, tenth, 'reading');
    const undone = await undo(reader, second);
    expect(undone.restored).toEqual([
      { bookId: novella, status: 'unread' },
      { bookId: third, status: 'want_to_read' },
    ]);
    expect(await statusOf(reader, third)).toBe('want_to_read');
    expect(await statusOf(reader, tenth)).toBe('reading');
    expect(await statusOf(reader, second)).toBe('abandoned');
  });

  it('does nothing for a book that is not abandoned, has no number, is an issue, or goes on in another copy', async () => {
    const nothing = { seriesName: null, markedBookIds: [], unfollowed: false };
    const series = await createSeries();
    const first = await addBook(series, '1');
    const copy = await addBook(series, '1');
    const later = await addBook(series, '2');
    expect(await drop(reader, first)).toEqual(nothing);
    await setStatus(reader, first, 'abandoned');
    await setStatus(reader, copy, 'reading');
    expect(await drop(reader, first)).toEqual(nothing);

    const unnumbered = await addBook(series, null);
    await setStatus(reader, unnumbered, 'abandoned');
    expect(await drop(reader, unnumbered)).toEqual(nothing);

    const magazine = await createSeries('periodical');
    const issue = await addBook(magazine, '1');
    await addBook(magazine, '2');
    await setStatus(reader, issue, 'abandoned');
    expect(await drop(reader, issue)).toEqual(nothing);
    expect(await statusOf(reader, later)).toBe('unread');
  });

  it('leaves the wider series a book also belongs to alone', async () => {
    const main = await createSeries();
    const universe = await createSeries();
    const book = await addBook(main, '1');
    await ctx.db.insert(schema.bookSeriesMemberships).values({ bookId: book, seriesId: universe.id, seriesIndex: '1', displayOrder: 1 });
    const inUniverse = await addBook(universe, '2');
    await setStatus(reader, book, 'abandoned');
    expect((await drop(reader, book)).markedBookIds).toEqual([]);
    expect(await statusOf(reader, inUniverse)).toBe('unread');
  });

  it('hides a book in a library the reader cannot open', async () => {
    const series = await createSeries();
    const book = await addBook(series, '1');
    await addBook(series, '2', { hidden: true });
    const outside = await addBook(series, '3', { hidden: true });
    await setStatus(reader, book, 'abandoned');
    expect((await drop(reader, book)).markedBookIds).toEqual([]);
    expect((await call(reader, 'POST', `/books/${outside}/series-drop`)).status).toBe(404);
    expect((await call(reader, 'DELETE', `/books/${outside}/series-drop`)).status).toBe(404);
  });

  it('marks books added later once, until the reader comes back to the series', async () => {
    const series = await createSeries();
    const first = await addBook(series, '1');
    await setStatus(reader, first, 'abandoned');
    await drop(reader, first);

    const second = await addBook(series, '2');
    await sweep();
    expect(await statusOf(reader, second)).toBe('not_interested');
    expect(await statusOf(other, second)).toBe('unread');

    await setStatus(reader, second, 'unread');
    await sweep();
    expect(await statusOf(reader, second)).toBe('unread');

    await setStatus(reader, second, 'want_to_read');
    const third = await addBook(series, '3');
    await sweep();
    expect(await statusOf(reader, third)).toBe('unread');
  });

  it('unfollows the series, and leaving Abandoned puts everything back', async () => {
    const series = await createSeries();
    const first = await addBook(series, '1');
    const second = await addBook(series, '2');
    await follow(reader, series.name);
    await follow(other, series.name);
    await setStatus(reader, first, 'abandoned');
    expect(await drop(reader, first)).toEqual({ seriesName: series.name, markedBookIds: [second], unfollowed: true });
    expect(await followsOf(reader, series.name)).toHaveLength(0);
    expect(await followsOf(other, series.name)).toHaveLength(1);

    await setStatus(reader, first, 'reading');
    await vi.waitFor(async () => expect(await followsOf(reader, series.name)).toHaveLength(1), { timeout: 5_000 });
    expect((await followsOf(reader, series.name))[0]).toMatchObject({ autoRequest: true, audibleAsins: ['B0TEST'] });
    expect(await statusOf(reader, second)).toBe('unread');
    expect(await ctx.db.select().from(schema.releaseUnfollows).where(eq(schema.releaseUnfollows.name, series.name))).toHaveLength(0);
  });

  it('keeps the series dropped until its last abandoned book is taken back', async () => {
    const series = await createSeries();
    const [first, second, third] = [await addBook(series, '1'), await addBook(series, '2'), await addBook(series, '3')];
    const suppressed = () =>
      ctx.db
        .select({ skipRequests: schema.releaseUnfollows.skipRequests })
        .from(schema.releaseUnfollows)
        .where(eq(schema.releaseUnfollows.name, series.name));
    await follow(reader, series.name);
    await setStatus(reader, first, 'abandoned');
    await drop(reader, first);
    await setStatus(reader, second, 'abandoned');
    await drop(reader, second);

    await undo(reader, first);
    expect(await followsOf(reader, series.name)).toHaveLength(0);
    expect(await suppressed()).toEqual([{ skipRequests: true }]);
    await sweep();
    expect(await statusOf(reader, third)).toBe('not_interested');

    await undo(reader, second);
    expect(await followsOf(reader, series.name)).toHaveLength(1);
    expect(await suppressed()).toEqual([]);
    expect(await statusOf(reader, third)).toBe('unread');
  });

  it('undoes a drop whose book lost its Abandoned status without a notice', async () => {
    const series = await createSeries();
    const [first, second] = [await addBook(series, '1'), await addBook(series, '2')];
    await setStatus(reader, first, 'abandoned');
    await drop(reader, first);
    await ctx.db
      .update(schema.userBookStatus)
      .set({ status: 'read' })
      .where(and(eq(schema.userBookStatus.userId, reader.id), eq(schema.userBookStatus.bookId, first)));
    await sweep();
    expect(await statusOf(reader, second)).toBe('unread');
    expect(await ctx.db.select().from(schema.seriesDrops).where(eq(schema.seriesDrops.bookId, first))).toHaveLength(0);
  });

  it('does not request a book of the series through its followed author', async () => {
    const series = await createSeries();
    const first = await addBook(series, '1');
    await ctx.db.insert(schema.userPermissions).values({ userId: reader.id, permissionName: 'new_releases_access' });
    await ctx.db.insert(schema.releaseFollows).values({ userId: reader.id, kind: 'author', name: 'Ann Author', nameKey: 'ann author' });
    const [release] = await ctx.db
      .insert(schema.upcomingReleases)
      .values({
        workKey: `work-${randomUUID()}`,
        title: 'Next One',
        authors: ['Ann Author'],
        authorKeys: ['ann author'],
        seriesName: series.name,
        seriesKey: nameKey(series.name),
        releaseDate: '2999-01-01',
      })
      .returning({ id: schema.upcomingReleases.id });
    const pending = async () =>
      (await ctx.app.get(NewReleasesRepository).findPendingAutoRequests('request', 100)).filter((row) => row.releaseId === release.id);

    expect(await pending()).toHaveLength(1);
    await setStatus(reader, first, 'abandoned');
    await drop(reader, first);
    expect(await pending()).toHaveLength(0);
    await undo(reader, first);
    expect(await pending()).toHaveLength(1);
  });
});
