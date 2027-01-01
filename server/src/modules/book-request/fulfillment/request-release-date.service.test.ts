import { NEVER, of, throwError } from 'rxjs';

import { ReleaseDateSiteLookup } from './release-date-site-lookup.service';
import { isSettledDate, RequestReleaseDateService } from './request-release-date.service';

const ALL_SITES = ['amazon', 'itunes', 'kobo', 'google', 'hardcover', 'audible', 'librofm'];

function makeService(byProvider: Record<string, unknown[]>, request: Record<string, unknown> = {}) {
  const repo = {
    findById: vi.fn().mockResolvedValue({
      request: {
        id: 7,
        title: 'The Divine Shadow',
        authors: ['Lyndsay Ely'],
        mediaKind: 'audiobook',
        publishedDate: '2026-03-01',
        coverUrl: null,
        ...request,
      },
    }),
    recordReleaseCheck: vi.fn().mockResolvedValue(undefined),
    findUncheckedReleaseIds: vi.fn().mockResolvedValue([]),
    setPublishedDate: vi.fn().mockResolvedValue(undefined),
    setCoverUrlIfMissing: vi.fn().mockResolvedValue(true),
    findOpenAudiobookIds: vi.fn().mockResolvedValue([]),
    findOpenEbookIdsWithoutDate: vi.fn().mockResolvedValue([]),
    findOpenDatedIds: vi.fn().mockResolvedValue([]),
  };
  const metadata = {
    search: vi.fn((_params: unknown, keys: string[]): unknown =>
      of(...(byProvider[keys[0]!] ?? []).map((candidate) => ({ kind: 'candidate', candidate }))),
    ),
  };
  const gateway = { emitChanged: vi.fn() };
  const appSettings = { getValue: vi.fn().mockResolvedValue('true'), setValue: vi.fn() };
  const throttle = { isThrottled: vi.fn().mockReturnValue(false) };
  const providerConfig = {
    getProviderStatuses: vi.fn().mockResolvedValue(ALL_SITES.map((key) => ({ key, label: key, enabled: true, configured: true }))),
  };
  const hardcover = { findEbookEditions: vi.fn().mockResolvedValue({ editions: [] }) };
  const sites = new ReleaseDateSiteLookup(metadata as never, throttle as never, providerConfig as never, hardcover as never);
  const service = new RequestReleaseDateService(repo as never, sites, gateway as never, appSettings as never);
  return { service, repo, metadata, gateway, appSettings, throttle, providerConfig, hardcover };
}

describe('RequestReleaseDateService', () => {
  it('takes the audiobook date from Audible when it matches the book', async () => {
    const { service, repo, metadata } = makeService({
      audible: [{ title: 'The Divine Shadow', authors: ['Lyndsay Ely'], publishedDate: '2026-06-10' }],
    });
    await expect(service.enrich(7)).resolves.toBe(true);
    expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-06-10', 2026);
    expect(metadata.search).toHaveBeenCalledTimes(1);
  });

  it('falls back to Libro.fm when Audible has nothing', async () => {
    const { service, repo } = makeService({
      audible: [],
      librofm: [{ title: 'The Divine Shadow: A Novel', authors: ['Lyndsay Ely'], publishedDate: '2026-06-12' }],
    });
    await service.enrich(7);
    expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-06-12', 2026);
  });

  it('ignores a result by another author or with another title', async () => {
    const { service, repo } = makeService({
      audible: [
        { title: 'The Divine Shadow', authors: ['Someone Else'], publishedDate: '2026-06-10' },
        { title: 'A Different Book', authors: ['Lyndsay Ely'], publishedDate: '2026-06-11' },
      ],
      librofm: [],
    });
    await expect(service.enrich(7)).resolves.toBe(false);
    expect(repo.setPublishedDate).not.toHaveBeenCalled();
  });

  it('leaves an ebook request that already has a full date alone', async () => {
    const { service, metadata } = makeService({}, { mediaKind: 'ebook' });
    await expect(service.enrich(7)).resolves.toBe(false);
    expect(metadata.search).not.toHaveBeenCalled();
  });

  it('looks up an ebook without a date on Amazon first', async () => {
    const { service, repo, metadata } = makeService(
      { amazon: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026-05-19' }] },
      { mediaKind: 'ebook', title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: null },
    );
    await expect(service.enrich(7)).resolves.toBe(true);
    expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-05-19', 2026);
    expect(metadata.search).toHaveBeenCalledWith(expect.objectContaining({ mediaKind: 'ebook', isAudiobook: false }), ['amazon']);
  });

  it('knows an unnamed book by the stand-in title another shop gave it', async () => {
    const listing = { title: 'Untitled TTMC 6', displayTitle: 'Untitled TTMC 6: A Thursday Murder Club Mystery', publishedDate: '2027-09-14' };
    const unnamed = { mediaKind: 'ebook', title: 'Untitled Thursday Murder Club 6', authors: ['Richard Osman'], publishedDate: null };
    const { service, repo } = makeService({ amazon: [{ ...listing, authors: ['Richard Osman'] }] }, unnamed);
    await expect(service.enrich(7)).resolves.toBe(true);
    expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2027-09-14', 2027);

    const other = makeService({ amazon: [{ ...listing, authors: ['Someone Else'] }] }, unnamed);
    await expect(other.service.enrich(7)).resolves.toBe(false);
  });

  it('falls back to the other sites, in order, for an ebook', async () => {
    const { service, repo } = makeService(
      {
        amazon: [],
        kobo: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026' }],
        google: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026-05-19' }],
      },
      { mediaKind: 'ebook', title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: null },
    );
    await expect(service.enrich(7)).resolves.toBe(true);
    expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-05-19', 2026);
  });

  it('writes nothing when the date is already right', async () => {
    const { service, repo, gateway } = makeService({
      audible: [{ title: 'The Divine Shadow', authors: ['Lyndsay Ely'], publishedDate: '2026-03-01' }],
    });
    await service.enrich(7);
    expect(repo.setPublishedDate).not.toHaveBeenCalled();
    expect(gateway.emitChanged).not.toHaveBeenCalled();
  });

  it('never fills a cover outside the weekly re-check', async () => {
    const { service, repo } = makeService({
      audible: [{ title: 'The Divine Shadow', authors: ['Lyndsay Ely'], publishedDate: '2026-06-10', coverUrl: 'https://img.example/cover.jpg' }],
    });
    await service.enrich(7);
    expect(repo.setCoverUrlIfMissing).not.toHaveBeenCalled();
  });

  describe('what the sites said', () => {
    const ebook = { mediaKind: 'ebook', title: 'When the Light Died', authors: ['Joshua T. Calvert'], publishedDate: null };
    const match = { title: 'When the Light Died', authors: ['Joshua T. Calvert'] };

    function answering(metadata: { search: ReturnType<typeof vi.fn> }, answers: Record<string, unknown>) {
      metadata.search.mockImplementation((_params: unknown, keys: string[]) => answers[keys[0]!] ?? of());
    }

    it('carries on to the next site when one never answers', async () => {
      vi.useFakeTimers();
      try {
        const { service, repo, metadata } = makeService({}, ebook);
        answering(metadata, { kobo: NEVER, google: of({ kind: 'candidate', candidate: { ...match, publishedDate: '2026-08-04' } }) });
        const enriched = service.enrich(7);
        await vi.advanceTimersByTimeAsync(36_000);
        await expect(enriched).resolves.toBe(true);
        expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-08-04', 2026);
      } finally {
        vi.useRealTimers();
      }
    });

    it('remembers a refusal rather than reading it as nothing found', async () => {
      const { service, repo, metadata, gateway } = makeService({}, ebook);
      const problem = { reason: 'refused', httpStatus: 503 };
      answering(metadata, {
        amazon: of({ kind: 'status', status: { provider: 'amazon', outcome: 'failed', problem } }),
        itunes: throwError(() => new Error('socket hang up')),
        google: of({ kind: 'candidate', candidate: { ...match, publishedDate: '2026' } }),
      });
      await expect(service.enrich(7)).resolves.toBe(false);
      expect(repo.recordReleaseCheck).toHaveBeenCalledWith(7, expect.any(Date), true, [
        { provider: 'amazon', label: 'amazon', result: 'failed', outcome: 'failed', problem },
        { provider: 'itunes', label: 'Apple Books', result: 'failed', outcome: 'failed' },
        { provider: 'kobo', label: 'kobo', result: 'not_found' },
        { provider: 'google', label: 'google', result: 'no_date' },
        { provider: 'hardcover', label: 'hardcover', result: 'not_found' },
      ]);
      expect(gateway.emitChanged).toHaveBeenCalledTimes(1);
    });

    it('counts a failed request the site did not report itself', async () => {
      const { service, repo, metadata } = makeService({}, ebook);
      answering(metadata, { kobo: of({ kind: 'run', run: { provider: 'kobo', trouble: { reason: 'refused', httpStatus: 403 } } }) });
      await service.enrich(7);
      expect(repo.recordReleaseCheck).toHaveBeenCalledWith(7, expect.any(Date), true, expect.anything());
    });

    it('settles on nothing available when every site answered', async () => {
      const { service, repo, gateway } = makeService({}, ebook);
      await service.enrich(7);
      expect(repo.recordReleaseCheck).toHaveBeenCalledWith(7, expect.any(Date), false, expect.anything());
      expect(gateway.emitChanged).not.toHaveBeenCalled();
    });

    it('leaves out sites that are off, and claims nothing when none is on', async () => {
      const { service, repo, metadata, providerConfig } = makeService({}, ebook);
      providerConfig.getProviderStatuses.mockResolvedValue([
        { key: 'amazon', label: 'Amazon', enabled: false, configured: true },
        { key: 'google', label: 'Google Books', enabled: true, configured: false },
      ]);
      await service.enrich(7);
      expect(metadata.search).not.toHaveBeenCalled();
      expect(repo.recordReleaseCheck).toHaveBeenCalledWith(7, expect.any(Date), true, []);
    });

    it("uses only the ebook edition's own date on Hardcover", async () => {
      const { service, repo, metadata, hardcover } = makeService({}, { ...ebook, language: 'en' });
      answering(metadata, { hardcover: of({ kind: 'candidate', candidate: { ...match, providerId: 'light-died', publishedDate: '2020-01-01' } }) });
      hardcover.findEbookEditions.mockResolvedValueOnce({
        editions: [
          { title: 'When the Light Died', language: 'de', releaseDate: '2026-01-01' },
          { title: 'When the Light Died', language: 'en', releaseDate: '2026-08-04' },
        ],
      });
      await service.enrich(7);
      expect(hardcover.findEbookEditions).toHaveBeenCalledWith('light-died', expect.anything());
      expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-08-04', 2026);

      repo.setPublishedDate.mockClear();
      await service.enrich(7);
      expect(repo.setPublishedDate).not.toHaveBeenCalled();
    });

    it('asks every site when checked by hand, keeps the best one, and shares a check already running', async () => {
      const { service, repo, metadata } = makeService(
        { amazon: [{ ...match, publishedDate: '2026-08-04' }], google: [{ ...match, publishedDate: '2026-08-09' }] },
        ebook,
      );
      await Promise.all([service.checkNow(7), service.checkNow(7)]);
      expect(metadata.search).toHaveBeenCalledTimes(5);
      expect(repo.setPublishedDate).toHaveBeenCalledTimes(1);
      expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-08-04', 2026);
    });

    it('retries what could not be checked a day later, and sets aside what cannot be looked up', async () => {
      const { service, repo } = makeService({}, { ...ebook, title: ' ' });
      repo.findUncheckedReleaseIds.mockResolvedValue([7]);
      await service.retryUnchecked(new Date('2026-12-29T12:43:00Z'));
      expect(repo.findUncheckedReleaseIds).toHaveBeenCalledWith(new Date('2026-12-28T12:43:00Z'), 40);
      expect(repo.recordReleaseCheck).toHaveBeenCalledWith(7, expect.any(Date), true, []);
    });
  });

  describe('weekly re-check', () => {
    const lease = { mediaKind: 'ebook', title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026-05-19' };

    // Before the dates below, so they are releases still to come.
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-02-01T12:00:00Z'), toFake: ['Date'] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function recheck(service: RequestReleaseDateService, repo: { findOpenDatedIds: ReturnType<typeof vi.fn> }) {
      repo.findOpenDatedIds.mockResolvedValue([7]);
      await service.runWeeklyRecheck(new Date('2026-11-15T10:23:00Z'));
    }

    it('updates an ebook date that moved and fills a missing cover from the matched result, going live', async () => {
      const { service, repo, metadata, gateway, appSettings } = makeService(
        {
          amazon: [
            { title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026-07-07', coverUrl: 'https://img.example/lease.jpg' },
          ],
        },
        lease,
      );
      appSettings.getValue.mockResolvedValue(null);
      await recheck(service, repo);

      expect(appSettings.setValue).toHaveBeenCalledWith('book_request_weekly_recheck_last_run', '2026-11-15T10:23:00.000Z');
      expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-07-07', 2026);
      expect(repo.setCoverUrlIfMissing).toHaveBeenCalledWith(7, 'https://img.example/lease.jpg');
      expect(gateway.emitChanged).toHaveBeenCalledTimes(1);
      expect(metadata.search).toHaveBeenCalledWith(expect.anything(), ['amazon'], {
        directive: { policy: 'refresh', allowFallback: true },
      });
      expect(metadata.search).toHaveBeenCalledTimes(1);
    });

    it('keeps looking on the next site for a cover the first match lacked', async () => {
      const { service, repo, appSettings } = makeService(
        {
          amazon: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2026-05-19' }],
          kobo: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], coverUrl: 'https://kobo.example/lease.jpg' }],
        },
        lease,
      );
      appSettings.getValue.mockResolvedValue(null);
      await recheck(service, repo);

      expect(repo.setPublishedDate).not.toHaveBeenCalled();
      expect(repo.setCoverUrlIfMissing).toHaveBeenCalledWith(7, 'https://kobo.example/lease.jpg');
    });

    it('leaves a request that has a cover alone, and skips a site that asked to slow down', async () => {
      const { service, repo, metadata, appSettings, throttle } = makeService(
        { librofm: [{ title: 'The Divine Shadow', authors: ['Lyndsay Ely'], publishedDate: '2026-06-12', coverUrl: 'https://img.example/new.jpg' }] },
        { coverUrl: 'https://img.example/picked.jpg' },
      );
      appSettings.getValue.mockResolvedValue(null);
      throttle.isThrottled.mockImplementation((key: string) => key === 'audible');
      await recheck(service, repo);

      expect(metadata.search).toHaveBeenCalledTimes(1);
      expect(metadata.search).toHaveBeenCalledWith(expect.anything(), ['librofm'], expect.anything());
      expect(repo.setPublishedDate).toHaveBeenCalledWith(7, '2026-06-12', 2026);
      expect(repo.setCoverUrlIfMissing).not.toHaveBeenCalled();
    });

    it('waits a full week between runs', async () => {
      const { service, repo, appSettings } = makeService({});
      appSettings.getValue.mockResolvedValue('2026-11-10T10:23:00.000Z');
      await recheck(service, repo);
      expect(repo.findOpenDatedIds).not.toHaveBeenCalled();

      appSettings.getValue.mockResolvedValue('2026-11-08T10:23:00.000Z');
      await recheck(service, repo);
      expect(repo.findOpenDatedIds).toHaveBeenCalledWith(1000, 0);
    });

    it('keeps the date of a book that is already out when another past date turns up', async () => {
      vi.setSystemTime(new Date('2026-11-15T10:23:00Z'));
      const { service, repo, appSettings } = makeService(
        { amazon: [{ title: 'The Lease of Nature', authors: ['Anderson Boyd'], publishedDate: '2024-01-09' }] },
        { ...lease, coverUrl: 'https://img.example/picked.jpg' },
      );
      appSettings.getValue.mockResolvedValue(null);
      await recheck(service, repo);
      expect(repo.setPublishedDate).not.toHaveBeenCalled();
    });

    it('does not replace a date on a title match alone', async () => {
      const { service, repo, appSettings } = makeService(
        { amazon: [{ title: 'The Lease of Nature', authors: ['Someone Else'], publishedDate: '2026-07-07' }] },
        { ...lease, authors: [], coverUrl: 'https://img.example/picked.jpg' },
      );
      appSettings.getValue.mockResolvedValue(null);
      await recheck(service, repo);
      expect(repo.setPublishedDate).not.toHaveBeenCalled();
    });

    it('carries on from where a capped run stopped, then starts over', async () => {
      const { service, repo, appSettings } = makeService({});
      const settings = new Map<string, string>();
      appSettings.getValue.mockImplementation((key: string) => Promise.resolve(settings.get(key) ?? null));
      appSettings.setValue.mockImplementation((key: string, value: string) => {
        settings.set(key, value);
        return Promise.resolve();
      });
      repo.findById.mockResolvedValue(null);
      vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
        fn();
        return 0;
      }) as never);
      const full = Array.from({ length: 1000 }, (_, index) => index + 1);

      repo.findOpenDatedIds.mockResolvedValueOnce(full);
      await service.runWeeklyRecheck(new Date('2026-02-01T10:23:00Z'));
      expect(settings.get('book_request_weekly_recheck_cursor')).toBe('1000');

      repo.findOpenDatedIds.mockResolvedValueOnce([1001, 1002]);
      await service.runWeeklyRecheck(new Date('2026-02-09T10:23:00Z'));
      expect(repo.findOpenDatedIds).toHaveBeenLastCalledWith(1000, 1000);
      expect(settings.get('book_request_weekly_recheck_cursor')).toBe('');
      vi.restoreAllMocks();
    });
  });

  describe('isSettledDate', () => {
    const now = new Date('2026-11-15T00:00:00Z');
    it('settles only when the date on file and the one found are both in the past', () => {
      expect(isSettledDate('2026-05-19', '2024-01-09', now)).toBe(true);
      expect(isSettledDate('2026-05-19', '2027-01-09', now)).toBe(false);
      expect(isSettledDate('2027-05-19', '2026-01-09', now)).toBe(false);
      expect(isSettledDate(null, '2024-01-09', now)).toBe(false);
    });
  });
});
