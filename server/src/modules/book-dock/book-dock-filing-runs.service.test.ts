import { ConflictException, NotFoundException } from '@nestjs/common';
import type { BookDockFilingProgress, BookDockFinalizeResult } from '@bookorbit/types';

import { BookDockFilingRunsService, type BookDockFilingRun } from './book-dock-filing-runs.service';

const RESULT: BookDockFinalizeResult = { total: 2, succeeded: 1, failed: 1, results: [] };

function makeService() {
  const sent: Array<{ userId: number; progress: BookDockFilingProgress }> = [];
  const gateway = { emitFiling: vi.fn((userId: number, progress: BookDockFilingProgress) => sent.push({ userId, progress })) };
  return { service: new BookDockFilingRunsService(gateway as never), sent };
}

function heldFiling() {
  let run!: BookDockFilingRun;
  let finish!: (result: BookDockFinalizeResult) => void;
  let fail!: (error: Error) => void;
  const file = (started: BookDockFilingRun) => {
    run = started;
    return new Promise<BookDockFinalizeResult>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
  };
  return { file, run: () => run, finish: (result = RESULT) => finish(result), fail: (error: Error) => fail(error) };
}

describe('BookDockFilingRunsService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells the person filing how far it is after every file', async () => {
    const { service, sent } = makeService();
    const filing = heldFiling();
    const done = service.track(7, 'r1', filing.file);

    filing.run().begin(2);
    filing.run().fileStarted('Dune');
    filing.run().fileFinished(true);
    filing.run().fileFinished(false);
    filing.finish();
    await done;

    expect(sent.every(({ userId }) => userId === 7)).toBe(true);
    expect(sent.map(({ progress }) => [progress.status, progress.done, progress.total, progress.failed, progress.currentTitle])).toEqual([
      ['filing', 0, 2, 0, null],
      ['filing', 0, 2, 0, 'Dune'],
      ['filing', 1, 2, 0, 'Dune'],
      ['filing', 2, 2, 1, 'Dune'],
      ['finished', 2, 2, 1, null],
    ]);
  });

  it('ends on the counts of the result, also when files left the dock another way', async () => {
    const { service, sent } = makeService();
    const filing = heldFiling();
    const done = service.track(7, 'r1', filing.file);
    filing.run().begin(5);
    filing.run().fileFinished(true);
    filing.run().fileFinished(false);
    filing.finish({ ...RESULT, notStarted: 1 });
    await done;

    expect(sent.at(-1)?.progress).toMatchObject({ status: 'finished', total: 3, done: 2, failed: 1 });
  });

  it('lists only filings of the person asking that are still going', async () => {
    const { service } = makeService();
    const mine = heldFiling();
    const theirs = heldFiling();
    const mineDone = service.track(7, 'r1', mine.file);
    void service.track(8, 'r2', theirs.file);

    expect(service.active(7).map((progress) => progress.runId)).toEqual(['r1']);

    mine.finish();
    await mineDone;
    expect(service.active(7)).toEqual([]);
    expect(service.active(8).map((progress) => progress.runId)).toEqual(['r2']);
  });

  it('keeps the result for a page whose request was cut off, then forgets it', async () => {
    vi.useFakeTimers();
    const { service } = makeService();
    const filing = heldFiling();
    const done = service.track(7, 'r1', filing.file);
    expect(service.get(7, 'r1').result).toBeNull();

    filing.finish();
    await done;
    expect(service.get(7, 'r1')).toMatchObject({ progress: { status: 'finished' }, result: RESULT });

    vi.advanceTimersByTime(11 * 60_000);
    expect(() => service.get(7, 'r1')).toThrow(NotFoundException);
  });

  it("neither shows nor stops someone else's filing", () => {
    const { service } = makeService();
    const filing = heldFiling();
    void service.track(7, 'r1', filing.file);

    expect(() => service.get(8, 'r1')).toThrow(NotFoundException);
    expect(() => service.stop(8, 'r1')).toThrow(NotFoundException);
    expect(filing.run().stopRequested).toBe(false);
    expect(service.stop(7, 'r1').status).toBe('stopping');
    expect(filing.run().stopRequested).toBe(true);
  });

  it('refuses to start the same filing twice', async () => {
    const { service } = makeService();
    void service.track(7, 'r1', heldFiling().file);

    await expect(service.track(7, 'r1', heldFiling().file)).rejects.toThrow(ConflictException);
  });

  it('ends a filing that broke, so no page waits for it', async () => {
    const { service, sent } = makeService();
    const filing = heldFiling();
    const done = service.track(7, 'r1', filing.file);
    filing.fail(new Error('database is gone'));

    await expect(done).rejects.toThrow('database is gone');
    expect(sent.at(-1)?.progress.status).toBe('finished');
    expect(() => service.get(7, 'r1')).toThrow(NotFoundException);
  });
});
