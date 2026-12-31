import { Logger } from '@nestjs/common';

import type { NewReleasesRepository, UpcomingReleaseRow } from './new-releases.repository';
import type { NewReleasesService } from './new-releases.service';
import { ReleaseDetailsService } from './release-details.service';
import type { ReleaseSourcesService } from './release-sources.service';

const NOW = Date.parse('2026-11-13T12:00:00Z');
const DAY_MS = 86_400_000;
const FOUND = { description: '<p>Long</p>', narrators: ['A Reader'], durationSeconds: 3600 };
const NOTHING = { description: null, narrators: [], durationSeconds: null };

function row(id: number, details: UpcomingReleaseRow['details'] = null): UpcomingReleaseRow {
  return { id, sources: [], details } as unknown as UpcomingReleaseRow;
}

function daysAgo(days: number): string {
  return new Date(NOW - days * DAY_MS).toISOString();
}

describe('ReleaseDetailsService', () => {
  const findReleaseById = vi.fn<NewReleasesRepository['findReleaseById']>();
  const findDueDetails = vi.fn<NewReleasesRepository['findDueDetails']>();
  const saveDetails = vi.fn<NewReleasesRepository['saveDetails']>();
  const lookUp = vi.fn<ReleaseSourcesService['details']>();
  const status = vi.fn<ReleaseSourcesService['status']>();
  let service: ReleaseDetailsService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    findReleaseById.mockImplementation((id) => Promise.resolve(row(id)));
    findDueDetails.mockResolvedValue([]);
    status.mockResolvedValue({ hardcover: false, audible: true, google: false });
    lookUp.mockResolvedValue({ details: FOUND, failed: false });
    service = new ReleaseDetailsService(
      { findReleaseById, findDueDetails, saveDetails } as unknown as NewReleasesRepository,
      { details: lookUp, status } as unknown as ReleaseSourcesService,
      { serverSettings: () => Promise.resolve({ language: 'en', strictLanguage: false }) } as unknown as NewReleasesService,
    );
    service.setPaceForTesting(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('get', () => {
    it('looks a new book up once and keeps what it finds', async () => {
      await expect(service.get(8, NOW)).resolves.toEqual(FOUND);
      expect(saveDetails).toHaveBeenCalledExactlyOnceWith(8, { ...FOUND, checkedAt: '2026-11-13T12:00:00.000Z' });
    });

    it('shows a kept summary at once however old it is', async () => {
      findReleaseById.mockResolvedValue(row(8, { ...FOUND, checkedAt: daysAgo(40) }));
      await expect(service.get(8, NOW)).resolves.toEqual(FOUND);
      expect(lookUp).not.toHaveBeenCalled();
    });

    it('asks again a day after nothing was found', async () => {
      findReleaseById.mockResolvedValue(row(8, { ...NOTHING, checkedAt: daysAgo(0.5) }));
      await expect(service.get(8, NOW)).resolves.toEqual(NOTHING);
      expect(lookUp).not.toHaveBeenCalled();

      findReleaseById.mockResolvedValue(row(8, { ...NOTHING, checkedAt: daysAgo(1.5) }));
      await expect(service.get(8, NOW)).resolves.toEqual(FOUND);
    });

    it('remembers for an hour that no site could answer, so the next opening does not wait', async () => {
      lookUp.mockResolvedValue({ details: NOTHING, failed: true });
      await expect(service.get(8, NOW)).resolves.toEqual(NOTHING);
      const saved = saveDetails.mock.calls[0]![1];
      findReleaseById.mockResolvedValue(row(8, saved));

      await service.get(8, NOW + 59 * 60_000);
      expect(lookUp).toHaveBeenCalledTimes(1);
      await service.get(8, NOW + 61 * 60_000);
      expect(lookUp).toHaveBeenCalledTimes(2);
    });

    it('shares one look between two openings of the same book', async () => {
      await Promise.all([service.get(8, NOW), service.get(8, NOW)]);
      expect(lookUp).toHaveBeenCalledTimes(1);
    });

    it('refuses a book that is not there', async () => {
      findReleaseById.mockResolvedValue(null);
      await expect(service.get(9)).rejects.toThrow('Release not found');
    });
  });

  describe('preload', () => {
    it('looks up every due book, batch by batch', async () => {
      findDueDetails.mockResolvedValueOnce([1, 2]).mockResolvedValueOnce([3]);
      await service.preload();
      expect(saveDetails.mock.calls.map(([id]) => id)).toEqual([1, 2, 3]);
      expect(findDueDetails).toHaveBeenCalledWith(50, expect.objectContaining({ freshDays: 7, emptyFreshDays: 1, language: 'en' }));
    });

    it('does nothing while every site is off', async () => {
      status.mockResolvedValue({ hardcover: false, audible: false, google: false });
      await service.preload();
      expect(findDueDetails).not.toHaveBeenCalled();
    });

    it('never lets a failed look replace what an earlier one found', async () => {
      vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
      findDueDetails.mockResolvedValueOnce([8]);
      findReleaseById.mockResolvedValue(row(8, { ...FOUND, checkedAt: daysAgo(8) }));
      lookUp.mockResolvedValue({ details: { ...NOTHING, description: '<p>Other site</p>' }, failed: true });
      await service.preload();
      expect(saveDetails).toHaveBeenCalledExactlyOnceWith(8, { ...FOUND, description: '<p>Other site</p>', checkedAt: daysAgo(6) });
    });

    it('leaves the rest for later once no site answers for five books in a row', async () => {
      findDueDetails.mockResolvedValue([1, 2, 3, 4, 5, 6, 7]);
      lookUp.mockResolvedValue({ details: NOTHING, failed: true });
      await service.preload();
      expect(lookUp).toHaveBeenCalledTimes(5);
    });

    it('carries on when one site is down but another has the summary', async () => {
      findDueDetails.mockResolvedValueOnce([1, 2, 3, 4, 5, 6, 7]);
      lookUp.mockResolvedValue({ details: FOUND, failed: true });
      await service.preload();
      expect(lookUp).toHaveBeenCalledTimes(7);
    });

    it('runs one pass at a time and stops when the server shuts down', async () => {
      findDueDetails.mockResolvedValue([1, 2, 3]);
      lookUp.mockImplementation(() => {
        service.onModuleDestroy();
        return Promise.resolve({ details: FOUND, failed: false });
      });
      await Promise.all([service.preload(), service.runScheduled()]);
      expect(lookUp).toHaveBeenCalledTimes(1);
    });

    it('survives a database error', async () => {
      findDueDetails.mockRejectedValueOnce(new Error('gone'));
      await expect(service.preload()).resolves.toBeUndefined();
      await service.preload();
      expect(findDueDetails).toHaveBeenCalledTimes(2);
    });

    it('starts a while after the server does', async () => {
      vi.useFakeTimers();
      service.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(status).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(status).toHaveBeenCalledTimes(1);
    });
  });
});
