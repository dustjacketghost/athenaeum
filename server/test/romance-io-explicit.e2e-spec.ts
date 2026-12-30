import { randomUUID } from 'crypto';

import { inArray } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { ExplicitContentRepository } from '../src/modules/explicit-content/explicit-content.repository';
import { RomanceIoChecksRepository } from '../src/modules/explicit-content/romance-io/romance-io-checks.repository';
import {
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createLibraryWithFolder,
  type AuthorizationMatrixE2EContext,
} from './e2e/authorization-matrix/authorization-matrix-harness';

describe('Romance.io explicit flags (e2e)', { timeout: 60_000 }, () => {
  let ctx!: AuthorizationMatrixE2EContext;
  let checks!: RomanceIoChecksRepository;
  let ids!: number[];

  beforeAll(async () => {
    ctx = await createAuthorizationMatrixE2EContext();
    checks = ctx.app.get(RomanceIoChecksRepository, { strict: false });
    const library = await createLibraryWithFolder(ctx, { name: `romance-io-${randomUUID()}` });
    const books = await ctx.db
      .insert(schema.books)
      .values(
        Array.from({ length: 6 }, (_, index) => ({
          libraryId: library.libraryId,
          libraryFolderId: library.libraryFolderId,
          folderPath: `romance-io-${index}`,
          status: 'present' as const,
        })),
      )
      .returning({ id: schema.books.id });
    ids = books.map((row) => row.id).sort((a, b) => a - b);
    const [author] = await ctx.db
      .insert(schema.authors)
      .values({ name: `Mara Quill ${randomUUID()}` })
      .returning({ id: schema.authors.id });
    await ctx.db
      .insert(schema.bookMetadata)
      .values(ids.map((bookId) => ({ bookId, title: `Book ${bookId}` })))
      .onConflictDoUpdate({ target: schema.bookMetadata.bookId, set: { title: 'Titled' } });
    // The last book has no author, so it cannot be matched.
    await ctx.db.insert(schema.bookAuthors).values(ids.slice(0, 5).map((bookId) => ({ bookId, authorId: author.id })));
  });

  beforeEach(async () => {
    await ctx.db.delete(schema.bookExplicitFlags).where(inArray(schema.bookExplicitFlags.bookId, ids));
    await ctx.db.delete(schema.romanceIoChecks).where(inArray(schema.romanceIoChecks.bookId, ids));
  });

  afterAll(async () => {
    await closeAuthorizationMatrixE2EContext(ctx);
  });

  const flags = async () => {
    const rows = await ctx.db.select().from(schema.bookExplicitFlags).where(inArray(schema.bookExplicitFlags.bookId, ids));
    return Object.fromEntries(rows.map((row) => [ids.indexOf(row.bookId), `${row.source}:${row.explicit}`]));
  };
  const due = async () => (await checks.findDue(100)).map((book) => ids.indexOf(book.bookId)).filter((index) => index >= 0);
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  it('looks up undecided books only, and again once an answer is old', async () => {
    await ctx.db.insert(schema.bookExplicitFlags).values([
      { bookId: ids[0], explicit: false, source: 'manual' },
      { bookId: ids[1], explicit: false, source: 'scene_skip' },
      { bookId: ids[2], explicit: false, source: 'romance_io' },
    ]);
    expect((await due()).sort()).toEqual([2, 3, 4]);

    await ctx.db.insert(schema.romanceIoChecks).values([
      { bookId: ids[2], outcome: 'level', level: 2, checkedAt: daysAgo(10) },
      { bookId: ids[3], outcome: 'failed', checkedAt: daysAgo(2) },
    ]);
    // Never looked up first, then the oldest answer.
    expect(await due()).toEqual([4, 3]);
  });

  it('follows the level, and never touches a decision someone else made', async () => {
    await ctx.db
      .insert(schema.romanceIoChecks)
      .values(ids.slice(0, 5).map((bookId, index) => ({ bookId, outcome: 'level' as const, level: index < 4 ? 4 : 3 })));
    await ctx.db.insert(schema.bookExplicitFlags).values([
      { bookId: ids[0], explicit: false, source: 'manual' },
      { bookId: ids[1], explicit: false, source: 'scene_skip' },
      { bookId: ids[2], explicit: false, source: 'file' },
    ]);
    const others = { 0: 'manual:false', 1: 'scene_skip:false', 2: 'file:false' };

    for (const bookId of ids.slice(0, 3)) await expect(checks.markBook(bookId, 4)).resolves.toBe(false);
    await checks.applyLevel(4);
    expect(await flags()).toEqual({ ...others, 3: 'romance_io:true' });
    await checks.applyLevel(3);
    expect(await flags()).toEqual({ ...others, 3: 'romance_io:true', 4: 'romance_io:true' });
    await checks.applyLevel(5);
    expect(await flags()).toEqual({ ...others, 3: 'romance_io:false', 4: 'romance_io:false' });
    await checks.applyLevel(4);
    await checks.applyLevel(null);
    expect(await flags()).toEqual({ ...others, 3: 'romance_io:false', 4: 'romance_io:false' });
  });

  it('keeps the level when a later look fails', async () => {
    await checks.save({ bookId: ids[3], outcome: 'level', romanceIoId: 'rio1', level: 4, label: 'Explicit open door' });
    await expect(checks.save({ bookId: ids[3], outcome: 'failed' })).resolves.toBe(true);
    await expect(checks.find(ids[3])).resolves.toMatchObject({ outcome: 'failed', level: 4, romanceIoId: 'rio1' });
    await expect(checks.save({ bookId: 2_000_000_000, outcome: 'no_match' })).resolves.toBe(false);
  });

  it('gives way to scenes a scan found, and to a scan that found none', async () => {
    const explicit = ctx.app.get(ExplicitContentRepository, { strict: false });
    await checks.save({ bookId: ids[3], outcome: 'level', level: 4, label: 'Explicit open door' });
    await checks.markBook(ids[3], 4);
    const [file] = await ctx.db
      .insert(schema.bookFiles)
      .values({
        bookId: ids[3],
        libraryFolderId: (
          await ctx.db
            .select()
            .from(schema.books)
            .where(inArray(schema.books.id, [ids[3]]))
        )[0].libraryFolderId!,
        ino: BigInt(Date.now()),
        absolutePath: `/books/${randomUUID()}.epub`,
        relPath: `${randomUUID()}.epub`,
        format: 'epub',
        role: 'content',
      })
      .returning({ id: schema.bookFiles.id });
    await explicit.markScanned([{ bookId: ids[3], fileId: file.id }]);
    expect(await flags()).toEqual({ 3: 'scene_skip:true' });

    await checks.save({ bookId: ids[4], outcome: 'level', level: 5, label: 'Explicit and plentiful' });
    await checks.markBook(ids[4], 4);
    await explicit.clearScanned([{ bookId: ids[4], fileId: file.id, scannedAt: new Date(Date.now() + 60_000) }]);
    await expect(checks.markBook(ids[4], 4)).resolves.toBe(false);
    expect((await flags())[4]).toBe('scene_skip:false');
  });
});
