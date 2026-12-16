import { APP_SETTING_KEYS } from '../constants/app-settings.constants';
import { SeriesTotalLibraryRepairService } from './series-total-library-repair.service';

/** Each select resolves to the next queued rows: the marker lookup first, then the series batches. */
function makeDb(selectResults: unknown[][]) {
  const queue = [...selectResults];
  const select = vi.fn(() => {
    const q: Record<string, unknown> = {};
    for (const method of ['from', 'where', 'orderBy']) q[method] = vi.fn(() => q);
    q.limit = vi.fn(() => Promise.resolve(queue.shift() ?? []));
    return q;
  });
  const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoNothing });
  const insert = vi.fn().mockReturnValue({ values });
  return { db: { select, insert } as never, select, values };
}

function makeService(db: never, followLibraryNumbers = vi.fn().mockResolvedValue(0)) {
  const service = new SeriesTotalLibraryRepairService(db, { followLibraryNumbers } as never);
  const logger = (service as unknown as { logger: { log: (m: string) => void; warn: (m: string) => void } }).logger;
  return {
    service,
    followLibraryNumbers,
    log: vi.spyOn(logger, 'log').mockImplementation(() => undefined),
    warn: vi.spyOn(logger, 'warn').mockImplementation(() => undefined),
  };
}

describe('SeriesTotalLibraryRepairService', () => {
  it('follows every series that has a total, in batches, then writes the marker', async () => {
    const { db, values } = makeDb([[], [{ id: 3 }, { id: 8 }], []]);
    const { service, followLibraryNumbers, log } = makeService(db, vi.fn().mockResolvedValue(1));

    await service.onApplicationBootstrap();

    expect(followLibraryNumbers).toHaveBeenCalledTimes(1);
    expect(followLibraryNumbers).toHaveBeenCalledWith([3, 8]);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ key: APP_SETTING_KEYS.SERIES_TOTALS_FOLLOW_LIBRARY }));
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/\[series\.totals_follow_library\] \[end\] durationMs=\d+ checked=2 raised=1 /));
  });

  it('does nothing once an earlier boot has run it', async () => {
    const { db, values } = makeDb([[{ key: APP_SETTING_KEYS.SERIES_TOTALS_FOLLOW_LIBRARY }]]);
    const { service, followLibraryNumbers, log } = makeService(db);

    await service.onApplicationBootstrap();

    expect(followLibraryNumbers).not.toHaveBeenCalled();
    expect(values).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs a failure without writing the marker, so the next boot tries again', async () => {
    const { db, values } = makeDb([[], [{ id: 3 }]]);
    const { service, warn } = makeService(db, vi.fn().mockRejectedValue(new Error('connection "lost"')));

    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();

    expect(values).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[series.totals_follow_library] [fail]'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('error="connection \\"lost\\""'));
  });
});
