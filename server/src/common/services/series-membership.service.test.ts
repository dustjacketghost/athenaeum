import { MAGAZINES_REGEX_METADATA } from '@bookorbit/types';

import { SeriesMembershipService } from './series-membership.service';
import { normalizeMetadataText, normalizeMetadataTextKey } from '../utils/metadata-text-normalize.utils';

vi.mock('../../db/book-sort-title', () => ({ refreshSeriesSortNames: vi.fn() }));

/** Names resolve through this map; a name mapped to 'pending' matches several series and waits for a pick. */
function makeSeriesIdentity(ids: Record<string, number | 'pending'>, variants: number[] = []) {
  return {
    normalizeDisplayName: vi.fn((name: string | null | undefined) => normalizeMetadataText(name)),
    normalizeName: vi.fn((name: string | null | undefined) => normalizeMetadataTextKey(name)),
    resolveForBook: vi.fn((name: string | null | undefined) => {
      const match = ids[normalizeMetadataTextKey(name) ?? ''];
      if (match === undefined) return Promise.resolve(null);
      return Promise.resolve(match === 'pending' ? { kind: 'pending' } : { kind: 'series', seriesId: match });
    }),
    createSeriesVariant: vi.fn(() => Promise.resolve(variants.shift() ?? null)),
  };
}

/**
 * A stand-in for the query builder: chained calls return the same query, and awaiting a select
 * yields the next queued rows. Writes are recorded by table position: delete/insert/update calls.
 */
function fakeDb(selectResults: unknown[][] = []) {
  const queue = [...selectResults];
  const query = () => {
    const q: Record<string, unknown> = {};
    for (const method of ['from', 'where', 'orderBy', 'limit', 'innerJoin', 'leftJoin']) q[method] = vi.fn(() => q);
    q.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(queue.shift() ?? []).then(resolve, reject);
    return q;
  };
  const deleteWhere = vi.fn(() => Object.assign(Promise.resolve(undefined), { returning: vi.fn().mockResolvedValue([]) }));
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const updateSet = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
  const db = {
    select: vi.fn(() => query()),
    delete: vi.fn(() => ({ where: deleteWhere })),
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
    execute: vi.fn().mockResolvedValue(undefined),
  };
  return { db: db as never, raw: db, deleteWhere, insertValues, updateSet };
}

describe('SeriesMembershipService', () => {
  it('replaces memberships with normalized unique series and syncs primary scalar metadata', async () => {
    const identity = makeSeriesIdentity({ dune: 101, 'the expanse': 202 });
    const { db, raw, insertValues, updateSet } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(
      10,
      [
        { seriesName: '  Dune  ', seriesIndex: '1' },
        { seriesName: 'dune', seriesIndex: '2' },
        { seriesName: 'The   Expanse', seriesIndex: '5' },
        { seriesName: 'The Expanse', seriesIndex: null },
        { seriesName: '   ', seriesIndex: '3' },
      ],
      db,
    );

    expect(result).toEqual([
      { seriesId: 101, seriesName: 'Dune', seriesIndex: '1', unit: null, volumeIndex: null, displayOrder: 0, expectedBookCount: null, kind: 'books' },
      {
        seriesId: 202,
        seriesName: 'The Expanse',
        seriesIndex: '5',
        unit: null,
        volumeIndex: null,
        displayOrder: 1,
        expectedBookCount: null,
        kind: 'books',
      },
    ]);
    expect(raw.delete).toHaveBeenCalledTimes(2);
    expect(insertValues).toHaveBeenCalledTimes(1);
    expect(insertValues).toHaveBeenCalledWith([
      { bookId: 10, seriesId: 101, seriesIndex: '1', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 0 },
      { bookId: 10, seriesId: 202, seriesIndex: '5', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 1 },
    ]);
    expect(updateSet).toHaveBeenNthCalledWith(1, {
      seriesId: 101,
      seriesName: 'Dune',
      seriesIndex: '1',
      seriesUnit: null,
      seriesVolumeIndex: null,
      issueNumberEnd: null,
      seriesOrderDate: null,
      updatedAt: expect.any(Date),
    });
    expect(updateSet).toHaveBeenNthCalledWith(2, { updatedAt: expect.any(Date) });
  });

  it('lets the totals of the series the book joined and left follow its number', async () => {
    const identity = makeSeriesIdentity({ dune: 101 });
    const current = [
      { bookId: 10, seriesId: 55, seriesName: 'Old', seriesIndex: '50', unit: null, volumeIndex: null, displayOrder: 0, expectedBookCount: 50 },
    ];
    const { db } = fakeDb([current]);
    const followLibraryNumbers = vi.fn().mockResolvedValue(0);
    const service = new SeriesMembershipService(db, identity as never, { followLibraryNumbers } as never);

    await service.replaceForBook(10, [{ seriesName: 'Dune', seriesIndex: '5' }], db);

    expect(followLibraryNumbers).toHaveBeenCalledWith([55, 101], db);
  });

  it('does not insert membership rows when replacement normalizes to empty', async () => {
    const identity = makeSeriesIdentity({});
    const { db, raw, updateSet } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    await expect(service.replaceForBook(10, [{ seriesName: 'unknown' }], db)).resolves.toEqual([]);

    expect(raw.insert).not.toHaveBeenCalled();
    expect(updateSet).toHaveBeenNthCalledWith(1, {
      seriesId: null,
      seriesName: null,
      seriesIndex: null,
      seriesUnit: null,
      seriesVolumeIndex: null,
      issueNumberEnd: null,
      seriesOrderDate: null,
      updatedAt: expect.any(Date),
    });
  });

  it('keeps a picked series when it still carries the name, without matching by name', async () => {
    const identity = makeSeriesIdentity({ legacy: 'pending' });
    const { db, insertValues } = fakeDb([[], [], [{ id: 6 }]]);
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(10, [{ seriesName: 'Legacy', seriesIndex: '2', seriesId: 6 }], db);

    expect(result.map((ref) => ref.seriesId)).toEqual([6]);
    expect(identity.resolveForBook).not.toHaveBeenCalled();
    expect(insertValues).toHaveBeenCalledWith([
      { bookId: 10, seriesId: 6, seriesIndex: '2', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 0 },
    ]);
  });

  it('matches by name again when a picked series no longer carries the name', async () => {
    const identity = makeSeriesIdentity({ legacy: 5 });
    const { db } = fakeDb([[], []]);
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(10, [{ seriesName: 'Legacy', seriesId: 99 }], db);

    expect(result.map((ref) => ref.seriesId)).toEqual([5]);
  });

  it('starts a new same-named series when asked', async () => {
    const identity = makeSeriesIdentity({ legacy: 5 }, [12]);
    const { db } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(10, [{ seriesName: 'Legacy', newSeries: true }], db);

    expect(result.map((ref) => ref.seriesId)).toEqual([12]);
    expect(identity.resolveForBook).not.toHaveBeenCalled();
  });

  it('holds a series that matches several same-named ones, keeping its name as the main series', async () => {
    const identity = makeSeriesIdentity({ legacy: 'pending', 'other series': 7 });
    const { db, insertValues, updateSet } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(
      10,
      [
        { seriesName: 'Legacy', seriesIndex: '1' },
        { seriesName: 'Other Series', seriesIndex: '3' },
      ],
      db,
    );

    expect(result).toEqual([
      {
        seriesId: 7,
        seriesName: 'Other Series',
        seriesIndex: '3',
        unit: null,
        volumeIndex: null,
        displayOrder: 0,
        expectedBookCount: null,
        kind: 'books',
      },
    ]);
    expect(insertValues).toHaveBeenNthCalledWith(1, [
      { bookId: 10, seriesId: 7, seriesIndex: '3', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 0 },
    ]);
    expect(insertValues).toHaveBeenNthCalledWith(2, [
      { bookId: 10, seriesName: 'Legacy', seriesIndex: '1', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 0 },
    ]);
    expect(updateSet).toHaveBeenNthCalledWith(1, {
      seriesId: null,
      seriesName: 'Legacy',
      seriesIndex: '1',
      seriesUnit: null,
      seriesVolumeIndex: null,
      issueNumberEnd: null,
      seriesOrderDate: null,
      updatedAt: expect.any(Date),
    });
  });

  it('keeps the unit of a held main series in the book metadata', async () => {
    const identity = makeSeriesIdentity({ berserk: 'pending' });
    const { db, insertValues, updateSet } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    await service.replaceForBook(10, [{ seriesName: 'Berserk', seriesIndex: '12', unit: 'chapter', volumeIndex: '3' }], db);

    expect(insertValues).toHaveBeenCalledWith([
      { bookId: 10, seriesName: 'Berserk', seriesIndex: '12', seriesUnit: 'chapter', seriesVolumeIndex: '3', displayOrder: 0 },
    ]);
    expect(updateSet).toHaveBeenNthCalledWith(1, {
      seriesId: null,
      seriesName: 'Berserk',
      seriesIndex: '12',
      seriesUnit: 'chapter',
      seriesVolumeIndex: '3',
      issueNumberEnd: null,
      seriesOrderDate: null,
      updatedAt: expect.any(Date),
    });
  });

  it('keeps the unit of a held extra series in its waiting row', async () => {
    const identity = makeSeriesIdentity({ main: 7, berserk: 'pending' });
    const { db, insertValues } = fakeDb();
    const service = new SeriesMembershipService(db, identity as never);

    await service.replaceForBook(
      10,
      [
        { seriesName: 'Main', seriesIndex: '1' },
        { seriesName: 'Berserk', seriesIndex: '12', unit: 'chapter', volumeIndex: '3' },
      ],
      db,
    );

    expect(insertValues).toHaveBeenNthCalledWith(2, [
      { bookId: 10, seriesName: 'Berserk', seriesIndex: '12', seriesUnit: 'chapter', seriesVolumeIndex: '3', displayOrder: 1 },
    ]);
  });

  it('keeps a waiting series unit when a save omits it, and carries it once the series is picked', async () => {
    const identity = makeSeriesIdentity({ main: 7, berserk: 'pending' });
    const waiting = [{ bookId: 10, seriesName: 'Berserk', seriesIndex: '12', unit: 'issue', volumeIndex: null, displayOrder: 1 }];
    const held = fakeDb([[], waiting]);
    await new SeriesMembershipService(held.db, identity as never).replaceForBook(
      10,
      [
        { seriesName: 'Main', seriesIndex: '1' },
        { seriesName: 'Berserk', seriesIndex: '12' },
      ],
      held.db,
    );
    expect(held.insertValues).toHaveBeenNthCalledWith(2, [
      { bookId: 10, seriesName: 'Berserk', seriesIndex: '12', seriesUnit: 'issue', seriesVolumeIndex: null, displayOrder: 1 },
    ]);

    const picked = fakeDb([[], waiting, [{ id: 9 }]]);
    const result = await new SeriesMembershipService(picked.db, identity as never).replaceForBook(
      10,
      [
        { seriesName: 'Main', seriesIndex: '1' },
        { seriesName: 'Berserk', seriesIndex: '12', seriesId: 9 },
      ],
      picked.db,
    );
    expect(result[1]).toMatchObject({ seriesId: 9, unit: 'issue', volumeIndex: null });
  });

  it('keeps the stored unit when a save omits it, as released iOS builds do', async () => {
    const identity = makeSeriesIdentity({ berserk: 5 });
    const { db, insertValues } = fakeDb([
      [
        {
          bookId: 10,
          seriesId: 5,
          seriesName: 'Berserk',
          seriesIndex: '11',
          unit: 'chapter',
          volumeIndex: '3',
          displayOrder: 0,
          expectedBookCount: null,
        },
      ],
    ]);
    const service = new SeriesMembershipService(db, identity as never);

    const result = await service.replaceForBook(10, [{ seriesName: 'Berserk', seriesIndex: '12' }], db);

    expect(result[0]).toMatchObject({ unit: 'chapter', volumeIndex: '3' });
    expect(insertValues).toHaveBeenCalledWith([
      { bookId: 10, seriesId: 5, seriesIndex: '12', seriesUnit: 'chapter', seriesVolumeIndex: '3', displayOrder: 0 },
    ]);
  });

  it('clears the unit on null and drops the volume number from anything but a chapter or issue', async () => {
    const identity = makeSeriesIdentity({ berserk: 5, saga: 6 });
    const { db, insertValues } = fakeDb([
      [
        {
          bookId: 10,
          seriesId: 5,
          seriesName: 'Berserk',
          seriesIndex: '11',
          unit: 'chapter',
          volumeIndex: '3',
          displayOrder: 0,
          expectedBookCount: null,
        },
      ],
    ]);
    const service = new SeriesMembershipService(db, identity as never);

    await service.replaceForBook(
      10,
      [
        { seriesName: 'Berserk', seriesIndex: '12', unit: null, volumeIndex: '3' },
        { seriesName: 'Saga', seriesIndex: '2', unit: 'volume', volumeIndex: '9' },
      ],
      db,
    );

    expect(insertValues).toHaveBeenCalledWith([
      { bookId: 10, seriesId: 5, seriesIndex: '12', seriesUnit: null, seriesVolumeIndex: null, displayOrder: 0 },
      { bookId: 10, seriesId: 6, seriesIndex: '2', seriesUnit: 'volume', seriesVolumeIndex: null, displayOrder: 1 },
    ]);
  });

  it('promotes remaining memberships when legacy scalar metadata is cleared', async () => {
    const identity = makeSeriesIdentity({});
    const { db } = fakeDb([
      [{ seriesName: null, seriesIndex: null, seriesId: null, seriesUnit: null, seriesVolumeIndex: null }],
      [
        { bookId: 7, seriesId: 1, seriesName: 'Primary', seriesIndex: '1', unit: null, volumeIndex: null, displayOrder: 0, expectedBookCount: null },
        {
          bookId: 7,
          seriesId: 2,
          seriesName: 'Rest',
          seriesIndex: '2',
          unit: 'chapter',
          volumeIndex: null,
          displayOrder: 1,
          expectedBookCount: null,
        },
      ],
      [],
    ]);
    const service = new SeriesMembershipService(db, identity as never);
    const replaceForBook = vi.spyOn(service, 'replaceForBook').mockResolvedValue([]);

    await service.syncPrimaryFromMetadata(7, db);

    expect(replaceForBook).toHaveBeenCalledWith(7, [{ seriesId: 2, seriesName: 'Rest', seriesIndex: '2', unit: 'chapter', volumeIndex: null }], db);
  });

  it('keeps exact series and still-waiting series when the main series is rewritten', async () => {
    const identity = makeSeriesIdentity({});
    const { db } = fakeDb([
      [{ seriesName: 'Legacy', seriesIndex: '1', seriesId: 6 }],
      [{ bookId: 7, seriesId: 6, seriesName: 'Legacy', seriesIndex: '1', displayOrder: 0, expectedBookCount: null }],
      [{ bookId: 7, seriesName: 'Twisted Tales', seriesIndex: '4', displayOrder: 1 }],
    ]);
    const service = new SeriesMembershipService(db, identity as never);
    const replaceForBook = vi.spyOn(service, 'replaceForBook').mockResolvedValue([]);

    await service.syncPrimaryFromMetadata(7, db);

    expect(replaceForBook).toHaveBeenCalledWith(
      7,
      [
        { seriesId: 6, seriesName: 'Legacy', seriesIndex: '1', unit: null, volumeIndex: null, kind: 'books' },
        { seriesName: 'Twisted Tales', seriesIndex: '4' },
      ],
      db,
    );
  });

  describe('magazines', () => {
    const issueRow = {
      bookId: 10,
      seriesId: 5,
      seriesName: 'Wired',
      seriesIndex: '7',
      unit: 'issue',
      volumeIndex: null,
      displayOrder: 0,
      expectedBookCount: null,
      kind: 'periodical',
    };

    it('keeps an issue in the magazine when a save names the series it is in, and dates it', async () => {
      const identity = makeSeriesIdentity({ wired: 5 });
      const { db, raw } = fakeDb([[issueRow]]);
      const service = new SeriesMembershipService(db, identity as never);

      const result = await service.replaceForBook(10, [{ seriesName: 'Wired', seriesIndex: '8' }], db);

      expect(identity.resolveForBook).toHaveBeenCalledWith('Wired', expect.anything(), db, 'periodical');
      expect(result[0]).toMatchObject({ seriesId: 5, kind: 'periodical', unit: 'issue' });
      expect(raw.execute).toHaveBeenCalledTimes(1);
    });

    it('keeps a book in the book series of a name a magazine has too', async () => {
      const identity = makeSeriesIdentity({ dragon: 6 });
      const { db, raw } = fakeDb();
      const service = new SeriesMembershipService(db, identity as never);

      const result = await service.replaceForBook(10, [{ seriesName: 'Dragon', seriesIndex: '1' }], db);

      expect(identity.resolveForBook).toHaveBeenCalledWith('Dragon', expect.anything(), db, 'books');
      expect(result[0]).toMatchObject({ kind: 'books', unit: null });
      expect(raw.execute).not.toHaveBeenCalled();
    });

    it('joins a magazine by name in a library of magazines when a person named it', async () => {
      const identity = makeSeriesIdentity({ wired: 5 });
      const { db } = fakeDb([[], [], [{ kind: 'periodical' }], [{ rules: MAGAZINES_REGEX_METADATA, format: 'epub' }]]);
      const service = new SeriesMembershipService(db, identity as never);

      const result = await service.replaceForBook(10, [{ seriesName: 'Wired', seriesIndex: '9' }], db, { joinMagazines: true });

      expect(result[0]).toMatchObject({ kind: 'periodical', unit: 'issue' });
    });

    it('takes the kind the caller states over the one the book is in', async () => {
      const identity = makeSeriesIdentity({ wired: 7 });
      const { db } = fakeDb([[issueRow]]);
      const service = new SeriesMembershipService(db, identity as never);

      const result = await service.replaceForBook(10, [{ seriesName: 'Wired', kind: 'books' }], db);

      expect(identity.resolveForBook).toHaveBeenCalledWith('Wired', expect.anything(), db, 'books');
      expect(result[0]).toMatchObject({ seriesId: 7, kind: 'books' });
    });

    it('keeps the kind of the primary series when its name is rewritten on the book', async () => {
      const identity = makeSeriesIdentity({});
      const { db } = fakeDb([[{ seriesName: 'Wired UK', seriesIndex: '7', seriesId: null }], [issueRow], []]);
      const service = new SeriesMembershipService(db, identity as never);
      const replaceForBook = vi.spyOn(service, 'replaceForBook').mockResolvedValue([]);

      await service.syncPrimaryFromMetadata(10, db);

      expect(replaceForBook).toHaveBeenCalledWith(10, [expect.objectContaining({ seriesName: 'Wired UK', kind: 'periodical' })], db);
    });

    it('writes the end of a double issue number for a magazine only', async () => {
      const identity = makeSeriesIdentity({ wired: 5 });
      const { db, updateSet } = fakeDb([[issueRow]]);
      const service = new SeriesMembershipService(db, identity as never);

      await service.replaceForBook(10, [{ seriesName: 'Wired', seriesIndex: '7', seriesIndexEnd: '8' }], db);

      expect(updateSet).toHaveBeenNthCalledWith(1, expect.objectContaining({ seriesIndex: '7', issueNumberEnd: '8', seriesUnit: 'issue' }));
      expect(updateSet.mock.calls[0]![0]).not.toHaveProperty('seriesOrderDate');
    });
  });
});
