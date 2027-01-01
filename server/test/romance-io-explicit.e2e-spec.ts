import { randomUUID } from 'crypto';

import { inArray } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { BookConsolidationRepository } from '../src/modules/book-consolidation/book-consolidation.repository';
import { ExplicitContentRepository } from '../src/modules/explicit-content/explicit-content.repository';
import { RomanceIoChecksRepository } from '../src/modules/explicit-content/romance-io/romance-io-checks.repository';
import { RomanceIoLinksRepository } from '../src/modules/explicit-content/romance-io/romance-io-links.repository';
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

  it('looks a book up again once someone gives it another Romance.io id', async () => {
    await ctx.db
      .insert(schema.romanceIoChecks)
      .values(
        ids
          .slice(0, 5)
          .map((bookId, index) => ({ bookId, outcome: 'no_match' as const, romanceIoId: index === 1 ? 'same' : null, checkedAt: daysAgo(2) })),
      );
    await ctx.db.insert(schema.bookProviderIds).values([
      { bookId: ids[0], provider: 'romanceio', externalId: 'chosen', updatedAt: daysAgo(1) },
      { bookId: ids[1], provider: 'romanceio', externalId: 'same', updatedAt: daysAgo(1) },
      { bookId: ids[2], provider: 'romanceio', externalId: 'tried', updatedAt: daysAgo(3) },
      { bookId: ids[3], provider: 'other', externalId: 'chosen', updatedAt: daysAgo(1) },
    ]);
    expect(await due()).toEqual([0]);
    await ctx.db.delete(schema.bookProviderIds).where(inArray(schema.bookProviderIds.bookId, ids));
  });

  it('lists the books without a match, and leaves those set aside alone', async () => {
    const links = ctx.app.get(RomanceIoLinksRepository, { strict: false });
    const [{ libraryId }] = await ctx.db
      .select({ libraryId: schema.books.libraryId })
      .from(schema.books)
      .where(inArray(schema.books.id, [ids[0]]));
    const [group] = await ctx.db
      .insert(schema.ageGroups)
      .values({ name: `Middle Grade ${randomUUID()}` })
      .returning({ id: schema.ageGroups.id });
    await ctx.db.insert(schema.bookAgeGroups).values({ bookId: ids[1], ageGroupId: group.id });
    await ctx.db
      .insert(schema.romanceIoChecks)
      .values([
        ...[0, 1, 2].map((index) => ({ bookId: ids[index], outcome: 'no_match' as const, checkedAt: daysAgo(90) })),
        { bookId: ids[3], outcome: 'level', romanceIoId: 'rio1', level: 2 },
      ]);
    await ctx.db.insert(schema.bookExplicitFlags).values({ bookId: ids[2], explicit: false, source: 'manual' });
    const scope = { libraryIds: [libraryId], contentFilters: undefined };
    const shown = async (view: 'review' | 'linked' | 'ignored', filter = {}) =>
      (await links.find(scope, view, filter, 25, 0)).map((row) => ids.indexOf(row.bookId));

    await expect(links.count(scope, {})).resolves.toEqual({ review: 2, linked: 1, ignored: 0 });
    expect(await shown('review')).toEqual([0, 1]);
    expect(await shown('review', { ageGroupId: group.id })).toEqual([1]);
    expect(await shown('review', { q: 'mára quill' })).toEqual([0, 1]);
    expect(await shown('linked')).toEqual([3]);
    await expect(links.find({ ...scope, libraryIds: [] }, 'review', {}, 25, 0)).resolves.toEqual([]);

    await expect(links.setIgnored({ ...scope, libraryIds: [] }, true, { filter: {} })).resolves.toBe(0);
    await expect(links.setIgnored(scope, true, { filter: { ageGroupId: group.id } })).resolves.toBe(1);
    await expect(links.setIgnored(scope, true, { bookIds: [ids[3]] })).resolves.toBe(0);
    expect(await shown('ignored')).toEqual([1]);
    expect((await due()).sort()).toEqual([0, 4]);
    // Linking a book set aside brings it back.
    await checks.record({ bookId: ids[1], outcome: 'failed' }, 4);
    expect(await shown('ignored')).toEqual([1]);
    await checks.record({ bookId: ids[1], outcome: 'no_level', romanceIoId: 'rio2' }, 4);
    expect((await shown('linked')).sort()).toEqual([1, 3]);
    await expect(links.setIgnored(scope, true, { bookIds: [ids[0]] })).resolves.toBe(1);
    await expect(links.setIgnored(scope, false, { bookIds: [ids[0]] })).resolves.toBe(1);
    expect(await shown('review')).toEqual([0]);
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

    for (const bookId of ids.slice(0, 3)) await expect(checks.record({ bookId, outcome: 'level', level: 4 }, 4)).resolves.toBeNull();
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
    const level = { bookId: ids[3], outcome: 'level' as const, romanceIoId: 'rio1', level: 4, label: 'Explicit open door' };
    await expect(checks.record(level, 5)).resolves.toBeNull();
    await expect(checks.record({ bookId: ids[3], outcome: 'failed' }, 4)).resolves.toBeNull();
    await expect(checks.find(ids[3])).resolves.toMatchObject({ outcome: 'failed', level: 4, romanceIoId: 'rio1' });
    await expect(checks.record(level, 4)).resolves.toBe('marked');
    await expect(checks.record({ ...level, bookId: 2_000_000_000 }, 4)).resolves.toBeNull();
  });

  it('takes its own flag off when a corrected match has a lower level', async () => {
    const level = (bookId: number, value: number) => ({ bookId, outcome: 'level' as const, romanceIoId: 'rio1', level: value, label: 'x' });
    await expect(checks.record(level(ids[3], 5), 4)).resolves.toBe('marked');
    await expect(checks.record(level(ids[3], 2), 4)).resolves.toBe('cleared');
    await expect(checks.record(level(ids[3], 5), 4)).resolves.toBe('marked');
    await expect(checks.record({ bookId: ids[3], outcome: 'no_level', romanceIoId: 'rio2' }, 4)).resolves.toBe('cleared');
    await ctx.db.insert(schema.bookExplicitFlags).values({ bookId: ids[4], explicit: true, source: 'manual' });
    await expect(checks.record(level(ids[4], 2), 4)).resolves.toBeNull();
    expect(await flags()).toEqual({ 3: 'romance_io:false', 4: 'manual:true' });
  });

  it('drops an answer that comes after someone linked, ignored or edited the book', async () => {
    const links = ctx.app.get(RomanceIoLinksRepository, { strict: false });
    const [{ libraryId }] = await ctx.db
      .select({ libraryId: schema.books.libraryId })
      .from(schema.books)
      .where(inArray(schema.books.id, [ids[0]]));
    await ctx.db
      .insert(schema.romanceIoChecks)
      .values([0, 1, 2].map((index) => ({ bookId: ids[index], outcome: 'no_match' as const, checkedAt: daysAgo(90) })));
    const asked = new Map((await checks.findDue(100)).map((book) => [book.bookId, book]));

    await checks.record({ bookId: ids[0], outcome: 'level', romanceIoId: 'picked', level: 5, label: 'x' }, 4);
    await links.setIgnored({ libraryIds: [libraryId], contentFilters: undefined }, true, { bookIds: [ids[1]] });
    await checks.record({ bookId: ids[3], outcome: 'level', romanceIoId: 'picked', level: 2, label: 'x' }, 4);
    await ctx.db.insert(schema.bookProviderIds).values({ bookId: ids[4], provider: 'romanceio', externalId: 'chosen' });

    const late = { outcome: 'level' as const, romanceIoId: 'late', level: 4, label: 'x' };
    for (const index of [0, 1, 3, 4]) await expect(checks.record({ bookId: ids[index], ...late }, 4, asked.get(ids[index]))).resolves.toBeNull();
    await expect(checks.find(ids[0])).resolves.toMatchObject({ romanceIoId: 'picked', level: 5 });
    await expect(checks.find(ids[1])).resolves.toMatchObject({ outcome: 'no_match', ignoredAt: expect.any(Date) });
    await expect(checks.find(ids[3])).resolves.toMatchObject({ romanceIoId: 'picked' });
    await expect(checks.find(ids[4])).resolves.toBeNull();
    await expect(checks.record({ bookId: ids[2], ...late }, 4, asked.get(ids[2]))).resolves.toBe('marked');
    await ctx.db.delete(schema.bookProviderIds).where(inArray(schema.bookProviderIds.bookId, ids));
  });

  it('moves the level with its flag when books are merged', async () => {
    await checks.record({ bookId: ids[3], outcome: 'level', level: 5, label: 'Explicit and plentiful' }, 4);
    await checks.record({ bookId: ids[4], outcome: 'level', level: 2, label: 'Behind closed doors' }, 4);
    const consolidation = ctx.app.get(BookConsolidationRepository, { strict: false });
    await ctx.db.transaction((tx) => consolidation.moveSystemRows(tx, ids[4], ids[3], []));
    await expect(checks.find(ids[4])).resolves.toMatchObject({ level: 5 });
    await checks.applyLevel(4);
    expect(await flags()).toEqual({ 4: 'romance_io:true' });
  });

  it('gives way to scenes a scan found, and to a scan that found none', async () => {
    const explicit = ctx.app.get(ExplicitContentRepository, { strict: false });
    await checks.record({ bookId: ids[3], outcome: 'level', level: 4, label: 'Explicit open door' }, 4);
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

    const plentiful = { bookId: ids[4], outcome: 'level' as const, level: 5, label: 'Explicit and plentiful' };
    await checks.record(plentiful, 4);
    await explicit.clearScanned([{ bookId: ids[4], fileId: file.id, scannedAt: new Date(Date.now() + 60_000) }]);
    await expect(checks.record(plentiful, 4)).resolves.toBeNull();
    expect((await flags())[4]).toBe('scene_skip:false');
  });
});
