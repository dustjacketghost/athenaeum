import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import type { AppSettingsService } from '../app-settings/app-settings.service';
import type { AuthService } from '../auth/auth.service';
import type { BookRequestService } from '../book-request/book-request.service';
import type { LibraryService } from '../library/library.service';
import type { NewReleasesRepository } from './new-releases.repository';
import type { SourceRelease } from './release-merge';
import type { ReleaseSourcesService, ReleaseTarget } from './release-sources.service';
import { NewReleasesService } from './new-releases.service';

const TODAY = '2026-11-13';
const user = { id: 3 } as RequestUser;
const FILED = { request: { id: 51 } } as never;
const FILED_PAIR = { ebook: { request: { id: 51 } }, audiobook: { request: { id: 52 } } } as never;
const target: ReleaseTarget = { kind: 'author', name: 'Jane Writer', nameKey: 'janewriter', authorHint: null };

function report(overrides: Partial<SourceRelease> = {}): SourceRelease {
  return {
    source: 'hardcover',
    sourceId: '1:ebook',
    mediaKind: 'ebook',
    title: 'Next',
    authors: ['Jane Writer'],
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    isbn13: null,
    asin: null,
    date: '2027-03-09',
    ...overrides,
  };
}

describe('NewReleasesService', () => {
  let repository: {
    findReleasesByWorkKeys: ReturnType<typeof vi.fn<NewReleasesRepository['findReleasesByWorkKeys']>>;
    upsertRelease: ReturnType<typeof vi.fn<NewReleasesRepository['upsertRelease']>>;
    findOwnedBookId: ReturnType<typeof vi.fn<NewReleasesRepository['findOwnedBookId']>>;
    recordCheck: ReturnType<typeof vi.fn<NewReleasesRepository['recordCheck']>>;
    findLibraryAuthorsPage: ReturnType<typeof vi.fn<NewReleasesRepository['findLibraryAuthorsPage']>>;
    insertFollowsIfMissing: ReturnType<typeof vi.fn<NewReleasesRepository['insertFollowsIfMissing']>>;
    saveUserSettings: ReturnType<typeof vi.fn<NewReleasesRepository['saveUserSettings']>>;
    findReleaseById: ReturnType<typeof vi.fn<NewReleasesRepository['findReleaseById']>>;
    findPendingAutoRequests: ReturnType<typeof vi.fn<NewReleasesRepository['findPendingAutoRequests']>>;
    setRequested: ReturnType<typeof vi.fn<NewReleasesRepository['setRequested']>>;
    findDismissedWorks: ReturnType<typeof vi.fn<NewReleasesRepository['findDismissedWorks']>>;
    setUserState: ReturnType<typeof vi.fn<NewReleasesRepository['setUserState']>>;
    findDismissedReleases: ReturnType<typeof vi.fn<NewReleasesRepository['findDismissedReleases']>>;
    recordDiscoverRequests: ReturnType<typeof vi.fn<NewReleasesRepository['recordDiscoverRequests']>>;
    saveDetails: ReturnType<typeof vi.fn<NewReleasesRepository['saveDetails']>>;
    findUserSettings: ReturnType<typeof vi.fn<NewReleasesRepository['findUserSettings']>>;
    findSeriesAudibleAsins: ReturnType<typeof vi.fn<NewReleasesRepository['findSeriesAudibleAsins']>>;
    findSeriesHardcoverIds: ReturnType<typeof vi.fn<NewReleasesRepository['findSeriesHardcoverIds']>>;
    findFollowSiteIds: ReturnType<typeof vi.fn<NewReleasesRepository['findFollowSiteIds']>>;
    setAutoRequest: ReturnType<typeof vi.fn<NewReleasesRepository['setAutoRequest']>>;
    findFollow: ReturnType<typeof vi.fn<NewReleasesRepository['findFollow']>>;
    listForUser: ReturnType<typeof vi.fn<NewReleasesRepository['listForUser']>>;
    insertFollow: ReturnType<typeof vi.fn<NewReleasesRepository['insertFollow']>>;
    findLinkedAuthorNames: ReturnType<typeof vi.fn<NewReleasesRepository['findLinkedAuthorNames']>>;
    findFollowById: ReturnType<typeof vi.fn<NewReleasesRepository['findFollowById']>>;
    deleteAuthorFollowsByKeys: ReturnType<typeof vi.fn<NewReleasesRepository['deleteAuthorFollowsByKeys']>>;
    deleteFollow: ReturnType<typeof vi.fn<NewReleasesRepository['deleteFollow']>>;
    recordUnfollows: ReturnType<typeof vi.fn<NewReleasesRepository['recordUnfollows']>>;
    clearUnfollows: ReturnType<typeof vi.fn<NewReleasesRepository['clearUnfollows']>>;
    findUnfollowedKeys: ReturnType<typeof vi.fn<NewReleasesRepository['findUnfollowedKeys']>>;
  };
  let lookup: ReturnType<typeof vi.fn<ReleaseSourcesService['lookup']>>;
  let details: ReturnType<typeof vi.fn<ReleaseSourcesService['details']>>;
  let destinations: { ebook: { libraryId: number | null }; audiobook: { libraryId: number | null } };
  let formatPolicy: { defaultFormat: 'ebook' | 'audiobook' | 'pair' | null; locked: boolean };
  let libraryIds: number[];
  let submit: ReturnType<typeof vi.fn<BookRequestService['submit']>>;
  let submitPair: ReturnType<typeof vi.fn<BookRequestService['submitPair']>>;
  let findActingUser: ReturnType<typeof vi.fn<AuthService['findActingUser']>>;
  let appValues: Map<string, string>;
  let service: NewReleasesService;

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    repository = {
      findReleasesByWorkKeys: vi.fn<NewReleasesRepository['findReleasesByWorkKeys']>().mockResolvedValue([]),
      upsertRelease: vi.fn<NewReleasesRepository['upsertRelease']>().mockResolvedValue(undefined),
      findOwnedBookId: vi.fn<NewReleasesRepository['findOwnedBookId']>().mockResolvedValue(null),
      recordCheck: vi.fn<NewReleasesRepository['recordCheck']>().mockResolvedValue(undefined),
      findLibraryAuthorsPage: vi.fn<NewReleasesRepository['findLibraryAuthorsPage']>(),
      insertFollowsIfMissing: vi.fn<NewReleasesRepository['insertFollowsIfMissing']>(),
      saveUserSettings: vi.fn<NewReleasesRepository['saveUserSettings']>().mockResolvedValue(undefined),
      findReleaseById: vi.fn<NewReleasesRepository['findReleaseById']>(),
      findPendingAutoRequests: vi.fn<NewReleasesRepository['findPendingAutoRequests']>().mockResolvedValue([]),
      setRequested: vi.fn<NewReleasesRepository['setRequested']>().mockResolvedValue(undefined),
      findDismissedWorks: vi.fn<NewReleasesRepository['findDismissedWorks']>().mockResolvedValue(new Set()),
      setUserState: vi.fn<NewReleasesRepository['setUserState']>().mockResolvedValue(undefined),
      findDismissedReleases: vi.fn<NewReleasesRepository['findDismissedReleases']>().mockResolvedValue([]),
      recordDiscoverRequests: vi.fn<NewReleasesRepository['recordDiscoverRequests']>().mockResolvedValue(undefined),
      saveDetails: vi.fn<NewReleasesRepository['saveDetails']>().mockResolvedValue(undefined),
      findUserSettings: vi.fn<NewReleasesRepository['findUserSettings']>().mockResolvedValue({ userId: 3, delivery: 'request', retentionDays: 60 }),
      findSeriesAudibleAsins: vi.fn<NewReleasesRepository['findSeriesAudibleAsins']>().mockResolvedValue([]),
      findSeriesHardcoverIds: vi.fn<NewReleasesRepository['findSeriesHardcoverIds']>().mockResolvedValue([]),
      findFollowSiteIds: vi.fn<NewReleasesRepository['findFollowSiteIds']>().mockResolvedValue({ hardcoverIds: [], audibleAsins: [] }),
      setAutoRequest: vi.fn<NewReleasesRepository['setAutoRequest']>(),
      findFollow: vi.fn<NewReleasesRepository['findFollow']>().mockResolvedValue(null),
      listForUser: vi.fn<NewReleasesRepository['listForUser']>().mockResolvedValue([]),
      insertFollow: vi.fn<NewReleasesRepository['insertFollow']>(),
      findLinkedAuthorNames: vi.fn<NewReleasesRepository['findLinkedAuthorNames']>().mockResolvedValue([]),
      findFollowById: vi.fn<NewReleasesRepository['findFollowById']>(),
      deleteAuthorFollowsByKeys: vi.fn<NewReleasesRepository['deleteAuthorFollowsByKeys']>().mockResolvedValue(0),
      deleteFollow: vi.fn<NewReleasesRepository['deleteFollow']>().mockResolvedValue(true),
      recordUnfollows: vi.fn<NewReleasesRepository['recordUnfollows']>().mockResolvedValue(undefined),
      clearUnfollows: vi.fn<NewReleasesRepository['clearUnfollows']>().mockResolvedValue(undefined),
      findUnfollowedKeys: vi.fn<NewReleasesRepository['findUnfollowedKeys']>().mockResolvedValue(new Set()),
    };
    lookup = vi.fn<ReleaseSourcesService['lookup']>();
    submit = vi.fn<BookRequestService['submit']>().mockResolvedValue(FILED);
    submitPair = vi.fn<BookRequestService['submitPair']>().mockResolvedValue(FILED_PAIR);
    details = vi.fn<ReleaseSourcesService['details']>();
    destinations = { ebook: { libraryId: 5 }, audiobook: { libraryId: 6 } };
    libraryIds = [1, 2];
    formatPolicy = { defaultFormat: null, locked: false };
    findActingUser = vi.fn<AuthService['findActingUser']>();
    appValues = new Map([['new_releases_default_delivery', 'request']]);
    service = new NewReleasesService(
      repository as unknown as NewReleasesRepository,
      { lookup, details } as unknown as ReleaseSourcesService,
      { getValues: vi.fn<AppSettingsService['getValues']>(() => Promise.resolve(appValues)) } as unknown as AppSettingsService,
      {
        findAccessibleLibraryIds: vi.fn<LibraryService['findAccessibleLibraryIds']>(() => Promise.resolve(libraryIds)),
      } as unknown as LibraryService,
      {
        submit,
        submitPair,
        getDefaultDestinations: () => Promise.resolve(destinations),
        getFormatPolicy: () => Promise.resolve(formatPolicy),
      } as unknown as BookRequestService,
      { findActingUser } as unknown as AuthService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves what a lookup finds, marks books already in the library, and records the check', async () => {
    lookup.mockResolvedValue({ releases: [report()], failedSources: [], attempted: 1 });
    repository.findOwnedBookId.mockResolvedValue(42);

    await expect(service.checkTarget(target, TODAY)).resolves.toBe(1);

    expect(repository.upsertRelease).toHaveBeenCalledWith(expect.objectContaining({ title: 'Next', ebookDate: '2027-03-09' }), 42);
    expect(repository.recordCheck).toHaveBeenCalledWith(target, 1);
  });

  it('confirms a 1 January date once an earlier lookup from another source agrees', async () => {
    lookup.mockResolvedValue({ releases: [report({ date: '2027-01-01' })], failedSources: [], attempted: 1 });
    repository.findReleasesByWorkKeys.mockResolvedValue([
      { workKey: 'next|janewriter', sources: [report({ source: 'google', sourceId: 'g1', date: '2027-01-01' })] } as never,
    ]);

    await service.checkTarget(target, TODAY);

    expect(repository.upsertRelease).toHaveBeenCalledWith(expect.objectContaining({ ebookDate: '2027-01-01' }), null);
  });

  it('hands a series check the Audible and Hardcover ids of its books in the library', async () => {
    repository.findSeriesAudibleAsins.mockResolvedValue(['B0OWNED']);
    repository.findSeriesHardcoverIds.mockResolvedValue(['the-first-book']);
    lookup.mockResolvedValue({ releases: [], failedSources: [], attempted: 1 });
    const series: ReleaseTarget = { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: null };

    await service.checkTarget(series, TODAY);

    expect(repository.findSeriesAudibleAsins).toHaveBeenCalledWith('thesaga');
    expect(repository.findSeriesHardcoverIds).toHaveBeenCalledWith('thesaga');
    expect(lookup).toHaveBeenCalledWith({ ...series, audibleAsins: ['B0OWNED'], hardcoverIds: ['the-first-book'] }, TODAY);
  });

  it('hands a series check the ids kept with its follow when the library has none of it', async () => {
    repository.findFollowSiteIds.mockResolvedValue({ hardcoverIds: ['book-one'], audibleAsins: ['B0ONE'] });
    lookup.mockResolvedValue({ releases: [], failedSources: [], attempted: 1 });
    const series: ReleaseTarget = { kind: 'series', name: 'The Saga', nameKey: 'thesaga', authorHint: null };

    await service.checkTarget(series, TODAY);

    expect(lookup).toHaveBeenCalledWith({ ...series, audibleAsins: ['B0ONE'], hardcoverIds: ['book-one'] }, TODAY);
  });

  it('follows a series that is not in the library with its author, site ids and auto-request', async () => {
    repository.insertFollow.mockImplementation((_userId, input) =>
      Promise.resolve({ id: 8, createdAt: new Date(0), autoRequest: false, ...input } as never),
    );

    const followed = await service.follow(user, {
      kind: 'series',
      name: 'The Saga',
      author: ' Jane Writer ',
      autoRequest: true,
      hardcoverIds: ['book-one'],
    });

    expect(repository.insertFollow).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ nameKey: 'thesaga', authorHint: 'Jane Writer', seriesId: null, autoRequest: true, hardcoverIds: ['book-one'] }),
    );
    expect(followed.autoRequest).toBe(true);
  });

  it('switches auto-request for a series the user follows, and only theirs', async () => {
    repository.setAutoRequest.mockResolvedValueOnce({ id: 8, kind: 'series', createdAt: new Date(0), autoRequest: true } as never);
    await expect(service.setAutoRequest(user, 8, true)).resolves.toMatchObject({ id: 8, autoRequest: true });
    expect(repository.setAutoRequest).toHaveBeenCalledWith(3, 8, true);

    repository.setAutoRequest.mockResolvedValueOnce(null);
    await expect(service.setAutoRequest(user, 9, true)).rejects.toThrow('Follow not found');
  });

  it("says when the user's own setting already requests every followed series", async () => {
    await expect(service.seriesFollowState(user, 'The Saga')).resolves.toEqual({ follow: null, autoRequestsAllSeries: true });
    repository.findUserSettings.mockResolvedValue({ userId: 3, delivery: 'suggest', retentionDays: 60 });
    await expect(service.seriesFollowState(user, 'The Saga')).resolves.toEqual({ follow: null, autoRequestsAllSeries: false });
  });

  it('leaves a name due when every source failed', async () => {
    lookup.mockResolvedValue({ releases: [], failedSources: ['hardcover', 'audible'], attempted: 2 });

    await service.checkTarget(target, TODAY);

    expect(repository.recordCheck).not.toHaveBeenCalled();
  });

  it('follows every author a page at a time, keyed the same way releases are', async () => {
    repository.findLibraryAuthorsPage
      .mockResolvedValueOnce([
        { id: 1, name: 'Émile Zola' },
        { id: 2, name: 'Jane Writer' },
      ])
      .mockResolvedValueOnce([]);
    repository.insertFollowsIfMissing.mockResolvedValue(2);

    await expect(service.followAll(user, 'author')).resolves.toEqual({ added: 2, skipped: 0, skippedNames: [] });

    expect(repository.findLibraryAuthorsPage).toHaveBeenLastCalledWith([1, 2], 2, 1000);
    expect(repository.insertFollowsIfMissing).toHaveBeenCalledWith(3, [
      expect.objectContaining({ name: 'Émile Zola', nameKey: 'emilezola', authorId: 1 }),
      expect.objectContaining({ name: 'Jane Writer', nameKey: 'janewriter', authorId: 2 }),
    ]);
  });

  it('skips names the user unfollowed and says which, unless asked to follow them too (fork)', async () => {
    const page = [
      { id: 1, name: 'Émile Zola' },
      { id: 2, name: 'Jane Writer' },
    ];
    repository.findLibraryAuthorsPage.mockResolvedValueOnce(page).mockResolvedValueOnce([]);
    repository.findUnfollowedKeys.mockResolvedValue(new Set(['janewriter']));
    repository.insertFollowsIfMissing.mockResolvedValue(1);

    await expect(service.followAll(user, 'author')).resolves.toEqual({ added: 1, skipped: 1, skippedNames: ['Jane Writer'] });
    expect(repository.insertFollowsIfMissing).toHaveBeenCalledWith(3, [expect.objectContaining({ nameKey: 'emilezola' })]);
    expect(repository.clearUnfollows).not.toHaveBeenCalled();

    repository.findLibraryAuthorsPage.mockResolvedValueOnce(page).mockResolvedValueOnce([]);
    repository.insertFollowsIfMissing.mockResolvedValue(2);

    await expect(service.followAll(user, 'author', true)).resolves.toEqual({ added: 2, skipped: 0, skippedNames: [] });
    expect(repository.clearUnfollows).toHaveBeenCalledWith(3, 'author', ['janewriter']);
    expect(repository.insertFollowsIfMissing).toHaveBeenLastCalledWith(3, [
      expect.objectContaining({ nameKey: 'emilezola' }),
      expect.objectContaining({ nameKey: 'janewriter' }),
    ]);
  });

  it('saves the settings given and keeps the rest', async () => {
    await expect(service.updateUserSettings(user, { retentionDays: 60 })).resolves.toEqual({ delivery: 'request', retentionDays: 60 });
    expect(repository.saveUserSettings).toHaveBeenCalledWith(3, { retentionDays: 60 });
  });

  const listed = {
    id: 8,
    title: 'Next',
    authors: ['Jane Writer'],
    seriesName: null,
    seriesIndex: null,
    coverUrl: null,
    isbn13: null,
    ebookDate: '2027-03-09',
    audiobookDate: null,
    sources: [],
  } as never;

  it('requests a listed book in the formats with a date and marks it requested', async () => {
    repository.findReleaseById.mockResolvedValue(listed);

    await expect(service.requestRelease(user, 8, ['ebook'])).resolves.toEqual({ requested: ['ebook'], requestIds: [51] });

    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ mediaKind: 'ebook', title: 'Next', publishedDate: '2027-03-09' }), user);
    expect(repository.setRequested).toHaveBeenCalledWith(3, 8);
  });

  it('asks for the default formats when none are named', async () => {
    repository.findReleaseById.mockResolvedValue(listed);
    const { requested } = await service.requestRelease(user, 8);
    expect(requested).toEqual(await service.defaultRequestFormats());
  });

  it('requests both formats as one paired request, each with its own date', async () => {
    repository.findReleaseById.mockResolvedValue(listed);

    await expect(service.requestRelease(user, 8, ['ebook', 'audiobook'])).resolves.toEqual({
      requested: ['ebook', 'audiobook'],
      requestIds: [51, 52],
    });
    expect(repository.recordDiscoverRequests).toHaveBeenCalledWith(3, [51, 52]);

    expect(submit).not.toHaveBeenCalled();
    expect(submitPair).toHaveBeenCalledTimes(1);
    const [work, actor, halves] = submitPair.mock.calls[0]!;
    expect(work).toEqual(expect.objectContaining({ title: 'Next' }));
    expect(work).not.toHaveProperty('mediaKind');
    expect(work).not.toHaveProperty('publishedDate');
    expect(actor).toBe(user);
    expect(halves?.ebook).toEqual(expect.objectContaining({ publishedDate: '2027-03-09' }));
    expect(halves?.audiobook?.publishedDate).toBeUndefined();
    expect(repository.setRequested).toHaveBeenCalledWith(3, 8);
  });

  it('asks for the language the server lists, and names the only library when no default is set', async () => {
    repository.findReleaseById.mockResolvedValue(listed);
    destinations = { ebook: { libraryId: null }, audiobook: { libraryId: 6 } };
    libraryIds = [4];

    await service.requestRelease(user, 8, ['ebook', 'audiobook']);
    expect(submitPair.mock.calls[0]![0]).toMatchObject({ language: 'en', ebook: { targetLibraryId: 4 } });
    expect(submitPair.mock.calls[0]![0]).not.toHaveProperty('audiobook');
    await expect(service.hasDestination(user, ['ebook'])).resolves.toBe(true);

    libraryIds = [4, 5];
    appValues.set('new_releases_language', 'any');
    await service.requestRelease(user, 8, ['ebook']);
    expect(submit.mock.calls[0]![0]).not.toHaveProperty('targetLibraryId');
    expect(submit.mock.calls[0]![0]).not.toHaveProperty('language');
    await expect(service.hasDestination(user, ['ebook'])).resolves.toBe(false);
    await expect(service.hasDestination(user, ['audiobook'])).resolves.toBe(true);
  });

  it('starts one-click requests on the default request format, then on the New Releases one', async () => {
    appValues.set('new_releases_default_format', 'ebook');
    await expect(service.defaultRequestFormats()).resolves.toEqual(['ebook']);
    formatPolicy = { defaultFormat: 'audiobook', locked: false };
    await expect(service.defaultRequestFormats()).resolves.toEqual(['audiobook']);
    formatPolicy = { defaultFormat: 'pair', locked: false };
    await expect(service.defaultRequestFormats()).resolves.toEqual(['ebook', 'audiobook']);
  });

  it('never requests for somebody a book they hid on the other Discover shelf', async () => {
    repository.findPendingAutoRequests.mockResolvedValue([{ userId: 3, releaseId: 8 }]);
    repository.findReleaseById.mockResolvedValue(listed);
    findActingUser.mockResolvedValue({ ...user, isSuperuser: true } as never);
    repository.findDismissedWorks.mockImplementation((_, hashes) => Promise.resolve(new Set(hashes)));

    await expect(service.autoRequest()).resolves.toEqual({ filed: 0, failed: 0 });
    expect(submit).not.toHaveBeenCalled();
    expect(submitPair).not.toHaveBeenCalled();
  });

  it('shows a work again by every release hidden under its hash', async () => {
    const { title, authors } = listed as unknown as { title: string; authors: string[] };
    repository.findDismissedReleases.mockResolvedValue([
      { id: 8, title, authors },
      { id: 9, title: 'Another Book', authors },
    ]);
    const [{ workHash }] = await service.dismissedReleases(7);
    await service.showWork(7, workHash);
    expect(repository.setUserState).toHaveBeenCalledExactlyOnceWith(7, 8, null, workHash);
  });

  it('looks details up once, keeps them, and never lets a failed look replace them', async () => {
    const found = { description: '<p>Long</p>', narrators: ['A Reader'], durationSeconds: 3600 };
    const now = Date.parse('2026-11-13T12:00:00Z');
    repository.findReleaseById.mockResolvedValue(listed);
    details.mockResolvedValue({ details: found, failed: false });
    await expect(service.details(8, now)).resolves.toEqual(found);
    expect(repository.saveDetails).toHaveBeenCalledWith(8, { ...found, checkedAt: '2026-11-13T12:00:00.000Z' });

    repository.findReleaseById.mockResolvedValue({ ...(listed as object), details: { ...found, checkedAt: '2026-11-12T12:00:00.000Z' } } as never);
    await expect(service.details(8, now)).resolves.toEqual(found);
    expect(details).toHaveBeenCalledTimes(1);

    details.mockResolvedValue({ details: { description: null, narrators: [], durationSeconds: null }, failed: true });
    await expect(service.details(8, now + 30 * 86_400_000)).resolves.toEqual(found);
    expect(repository.saveDetails).toHaveBeenCalledTimes(1);

    details.mockResolvedValue({ details: { description: '<p>Other site</p>', narrators: [], durationSeconds: null }, failed: true });
    const merged = { ...found, description: '<p>Other site</p>' };
    await expect(service.details(8, now + 30 * 86_400_000)).resolves.toEqual(merged);
    const retryable = new Date(now + 24 * 86_400_000).toISOString();
    expect(repository.saveDetails).toHaveBeenLastCalledWith(8, { ...merged, checkedAt: retryable });

    repository.findReleaseById.mockResolvedValue(null);
    await expect(service.details(9)).rejects.toThrow('Release not found');
  });

  it('files each format on its own when the paired request is refused', async () => {
    repository.findReleaseById.mockResolvedValue(listed);
    submitPair.mockRejectedValueOnce(new Error('pairs not allowed'));

    await expect(service.requestRelease(user, 8, ['ebook', 'audiobook'])).resolves.toMatchObject({ requested: ['ebook', 'audiobook'] });

    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ mediaKind: 'audiobook', title: 'Next' }), user);
    expect(submit).not.toHaveBeenCalledWith(expect.objectContaining({ mediaKind: 'audiobook', publishedDate: expect.anything() }), user);
  });

  it('auto-requests the server default of both formats even when one has no date yet', async () => {
    repository.findPendingAutoRequests.mockResolvedValue([{ userId: 3, releaseId: 8 }]);
    repository.findReleaseById.mockResolvedValue(listed);
    findActingUser.mockResolvedValue({ id: 3, isSuperuser: false, permissions: ['new_releases_access', 'book_request_access'] } as never);

    await expect(service.autoRequest(1_000)).resolves.toEqual({ filed: 1, failed: 0 });

    expect(submitPair).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });

  it('requests for people set to have books requested, once, and holds back one that fails', async () => {
    appValues.set('new_releases_default_format', 'ebook');
    repository.findPendingAutoRequests.mockResolvedValue([
      { userId: 3, releaseId: 8 },
      { userId: 4, releaseId: 8 },
    ]);
    repository.findReleaseById.mockResolvedValue(listed);
    findActingUser.mockImplementation((id) =>
      Promise.resolve({ id, isSuperuser: false, permissions: ['new_releases_access', 'book_request_access'] } as never),
    );
    submit.mockResolvedValueOnce(FILED).mockRejectedValueOnce(new Error('format locked'));

    await expect(service.autoRequest(1_000)).resolves.toEqual({ filed: 1, failed: 1 });
    expect(repository.findPendingAutoRequests).toHaveBeenCalledWith('request', 100, { language: 'en', strict: false }, 0);
    expect(repository.setRequested).toHaveBeenCalledTimes(1);

    submit.mockClear();
    await service.autoRequest(2_000);
    expect(submit).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 4 }));
  });

  it('reads past a full page of requests that are waiting to be retried', async () => {
    appValues.set('new_releases_default_format', 'ebook');
    const stuck = Array.from({ length: 100 }, (_, index) => ({ userId: 3, releaseId: index + 1 }));
    repository.findPendingAutoRequests.mockImplementation((_delivery, _limit, _language, offset) =>
      Promise.resolve(offset === 0 ? stuck : offset === 100 ? [{ userId: 3, releaseId: 500 }] : []),
    );
    repository.findReleaseById.mockResolvedValue(listed);
    findActingUser.mockResolvedValue({ id: 3, isSuperuser: false, permissions: ['new_releases_access', 'book_request_access'] } as never);
    submit.mockRejectedValue(new Error('format locked'));

    await expect(service.autoRequest(1_000)).resolves.toEqual({ filed: 0, failed: 100 });

    submit.mockReset();
    submit.mockResolvedValue(FILED);
    await expect(service.autoRequest(2_000)).resolves.toEqual({ filed: 1, failed: 0 });
    expect(repository.findReleaseById).toHaveBeenLastCalledWith(500);
  });

  it('tries a request once when it shows up on two pages', async () => {
    appValues.set('new_releases_default_format', 'ebook');
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ userId: 3, releaseId: index + 1 }));
    repository.findPendingAutoRequests.mockImplementation((_delivery, _limit, _language, offset) =>
      Promise.resolve(offset === 0 ? firstPage : offset === 100 ? [{ userId: 3, releaseId: 100 }] : []),
    );
    repository.findReleaseById.mockResolvedValue(listed);
    findActingUser.mockResolvedValue({ id: 3, isSuperuser: false, permissions: ['new_releases_access', 'book_request_access'] } as never);
    submit.mockRejectedValue(new Error('format locked'));
    await service.autoRequest(1_000);
    submit.mockReset();
    submit.mockResolvedValue(FILED);
    repository.findPendingAutoRequests.mockImplementation((_delivery, _limit, _language, offset) =>
      Promise.resolve(
        offset === 0 ? [...firstPage.slice(0, 99), { userId: 3, releaseId: 700 }] : offset === 100 ? [{ userId: 3, releaseId: 700 }] : [],
      ),
    );

    await expect(service.autoRequest(2_000)).resolves.toEqual({ filed: 1, failed: 0 });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('never requests for someone without the permission', async () => {
    repository.findPendingAutoRequests.mockResolvedValue([{ userId: 5, releaseId: 8 }]);
    findActingUser.mockResolvedValue({ id: 5, isSuperuser: false, permissions: ['new_releases_access'] } as never);

    await service.autoRequest(1_000);

    expect(submit).not.toHaveBeenCalled();
    expect(submitPair).not.toHaveBeenCalled();
  });

  it('applies the strict language setting to the list and to automatic requests', async () => {
    appValues.set('new_releases_language', 'en');
    appValues.set('new_releases_language_strict', 'true');
    await service.autoRequest(1_000);
    expect(repository.findPendingAutoRequests).toHaveBeenCalledWith('request', 100, { language: 'en', strict: true }, 0);

    appValues.set('new_releases_language', 'any');
    await service.autoRequest(2_000);
    expect(repository.findPendingAutoRequests).toHaveBeenLastCalledWith('request', 100, { language: null, strict: false }, 0);
  });

  it('follows the other names of a followed author', async () => {
    repository.insertFollow.mockResolvedValue({ id: 1, kind: 'author', name: 'Seanan McGuire', createdAt: new Date() } as never);
    repository.findLinkedAuthorNames.mockResolvedValue([{ userId: 3, name: 'A. Deborah Baker', authorId: 40 }]);
    repository.insertFollowsIfMissing.mockResolvedValue(1);

    await service.follow(user, { kind: 'author', name: 'Seanan McGuire', authorId: 12 });

    expect(repository.findLinkedAuthorNames).toHaveBeenCalledWith({ userId: 3 }, true);
    expect(repository.insertFollowsIfMissing).toHaveBeenCalledWith(3, [
      expect.objectContaining({ kind: 'author', name: 'A. Deborah Baker', authorId: 40 }),
    ]);
  });

  it('unfollows the other names with the author', async () => {
    repository.findFollowById.mockResolvedValue({ id: 1, kind: 'author', name: 'Seanan McGuire', nameKey: 'seananmcguire' } as never);
    repository.findLinkedAuthorNames.mockResolvedValue([
      { userId: 3, name: 'Seanan McGuire', authorId: 12 },
      { userId: 3, name: 'A. Deborah Baker', authorId: 40 },
    ]);

    await service.unfollow(user, 1);

    expect(repository.findLinkedAuthorNames).toHaveBeenCalledWith({ userId: 3, followId: 1 }, false);
    expect(repository.deleteAuthorFollowsByKeys).toHaveBeenCalledWith(3, [expect.not.stringMatching(/^seananmcguire$/)]);
    expect(repository.deleteFollow).toHaveBeenCalledWith(3, 1);
    // Fork: remembered, the author and their other names, so Follow all asks before following them again.
    expect(repository.recordUnfollows).toHaveBeenCalledWith(3, [
      expect.objectContaining({ kind: 'author', nameKey: 'seananmcguire' }),
      expect.objectContaining({ kind: 'author', name: 'A. Deborah Baker', authorId: 40 }),
    ]);
  });

  it('forgets an unfollow when the person follows the name again (fork)', async () => {
    repository.insertFollow.mockResolvedValue({ id: 1, kind: 'series', name: 'The Saga', createdAt: new Date() } as never);

    await service.follow(user, { kind: 'series', name: 'The Saga' });

    expect(repository.clearUnfollows).toHaveBeenCalledWith(3, 'series', ['thesaga']);
  });

  it('does not bring back an unfollowed other name of a followed author (fork)', async () => {
    repository.findLinkedAuthorNames.mockResolvedValue([{ userId: 3, name: 'A. Deborah Baker', authorId: 40 }]);
    repository.findUnfollowedKeys.mockResolvedValue(new Set(['adeborahbaker']));
    repository.insertFollowsIfMissing.mockResolvedValue(0);

    await service.followLinkedNames(3);

    expect(repository.insertFollowsIfMissing).toHaveBeenCalledWith(3, []);
  });
});

describe('NewReleasesService lists, follows and states (fork)', () => {
  const followRow = {
    id: 4,
    kind: 'series',
    name: 'The Expanse',
    authorHint: 'James S. A. Corey',
    authorId: null,
    seriesId: 12,
    createdAt: new Date('2026-11-01T00:00:00Z'),
  };

  function setup() {
    const repository = {
      findFollow: vi.fn().mockResolvedValue(followRow),
      listFollows: vi.fn().mockResolvedValue({ items: [followRow], total: 1 }),
      findReleaseById: vi.fn().mockResolvedValue({ id: 9, title: 'Leviathan Falls', authors: ['Jane Writer'] }),
      findDismissedWorks: vi.fn().mockResolvedValue(new Set()),
      setUserState: vi.fn().mockResolvedValue(undefined),
      findLinkedAuthorNames: vi.fn().mockResolvedValue([]),
      findUserSettings: vi.fn().mockResolvedValue({ userId: 3, delivery: null, retentionDays: 30 }),
      countFollows: vi.fn().mockResolvedValue({ author: 1, series: 2 }),
      lastCheckedAt: vi.fn().mockResolvedValue(new Date('2026-11-12T08:00:00Z')),
      countUncheckedFollows: vi.fn().mockResolvedValue(0),
      listForUser: vi.fn().mockResolvedValue([
        {
          id: 9,
          title: 'Leviathan Falls',
          authors: ['Jane Writer'],
          seriesName: 'The Expanse',
          seriesIndex: '9',
          coverUrl: null,
          ebookDate: '2026-11-17',
          audiobookDate: null,
          releaseDate: '2026-11-17',
          matchedFollows: ['series'],
          state: null,
          isbn13: '9780316332910',
          sources: [
            { source: 'hardcover', slug: 'leviathan-falls', mediaKind: 'ebook', asin: 'B08' },
            { source: 'audible', sourceId: 'B09' },
            { source: 'google', sourceId: 'g-1' },
          ],
        },
      ]),
      findLibraryLinks: vi.fn().mockResolvedValue({
        authors: new Map([['jane writer', 21]]),
        series: new Map([['the expanse', 12]]),
      }),
    };
    const sources = { status: vi.fn().mockResolvedValue([]) };
    const appSettings = { getValues: vi.fn().mockResolvedValue(new Map([['new_releases_default_delivery', 'suggest']])) };
    const libraries = { findAccessibleLibraryIds: vi.fn().mockResolvedValue([1]) };
    const service = new NewReleasesService(
      repository as unknown as NewReleasesRepository,
      sources as unknown as ReleaseSourcesService,
      appSettings as unknown as AppSettingsService,
      libraries as unknown as LibraryService,
      {} as BookRequestService,
      {} as AuthService,
    );
    return { service, repository, libraries };
  }

  it('finds a follow by its name key and finds none for a name with no letters', async () => {
    const { service, repository } = setup();
    await expect(service.findFollow(user, 'series', 'The Expanse')).resolves.toMatchObject({ id: 4, createdAt: '2026-11-01T00:00:00.000Z' });
    await expect(service.findFollow(user, 'series', '  ')).resolves.toBeNull();
    expect(repository.findFollow).toHaveBeenCalledTimes(1);
    repository.findFollow.mockResolvedValueOnce(null);
    await expect(service.findFollow(user, 'author', 'Nobody')).resolves.toBeNull();
  });

  it('keeps the follows page within bounds and trims the search', async () => {
    const { service, repository } = setup();
    await expect(service.listFollows(user, { search: '  expanse ', offset: -5, limit: 1000 })).resolves.toMatchObject({ total: 1 });
    expect(repository.listFollows).toHaveBeenCalledWith(3, null, 'expanse', 0, 200);
    await service.listFollows(user, { kind: 'author', search: '   ' });
    expect(repository.listFollows).toHaveBeenLastCalledWith(3, 'author', null, 0, 50);
  });

  it('refuses to set the state of a release that does not exist', async () => {
    const { service, repository } = setup();
    await service.setState(user, 9, 'dismissed');
    expect(repository.setUserState).toHaveBeenCalledWith(3, 9, 'dismissed', expect.stringMatching(/^[a-f0-9]{64}$/));
    repository.findReleaseById.mockResolvedValueOnce(null);
    await expect(service.setState(user, 10, null)).rejects.toThrow('Release not found');
  });

  it('leaves out a book hidden on the For you shelf, or lists it as hidden when asked', async () => {
    const { service, repository } = setup();
    repository.findDismissedWorks.mockImplementation((_: number, hashes: string[]) => Promise.resolve(new Set(hashes)));
    await expect(service.overview(user)).resolves.toMatchObject({ items: [] });
    await expect(service.overview(user, { includeHidden: true })).resolves.toMatchObject({ items: [{ id: 9, state: 'dismissed' }] });
  });

  it('links listed authors and series to the library and gathers each book site id', async () => {
    const { service, repository, libraries } = setup();
    const overview = await service.overview(user);

    expect(libraries.findAccessibleLibraryIds).toHaveBeenCalledWith(user);
    expect(repository.findLibraryLinks).toHaveBeenCalledWith(['jane writer'], ['The Expanse'], [1]);
    expect(overview.items[0]).toMatchObject({
      authorLinks: [{ name: 'Jane Writer', authorId: 21 }],
      seriesId: 12,
      providerIds: { hardcover: 'leviathan-falls', amazon: 'B08', audible: 'B09', google: 'g-1' },
    });
    expect(overview).toMatchObject({ effectiveDelivery: 'suggest', lastCheckedAt: '2026-11-12T08:00:00.000Z', checking: false });
  });

  it('lists the audiobook cover beside the ebook cover it shows', async () => {
    const { service, repository } = setup();
    const [row] = (await repository.listForUser()) as [object];
    const tall = 'https://assets.hardcover.app/next.jpg';
    const square = 'https://m.media-amazon.com/images/I/51abc._SL500_.jpg';
    const sources = [
      { source: 'hardcover', coverUrl: tall },
      { source: 'audible', sourceId: 'B09', coverUrl: square },
    ];
    repository.listForUser.mockResolvedValueOnce([{ ...row, coverUrl: tall, sources }]);
    await expect(service.overview(user)).resolves.toMatchObject({
      items: [{ coverUrl: tall, coverShape: 'portrait', otherCoverUrl: square }],
    });
  });

  it('skips the library lookup when nothing listed names an author or series', async () => {
    const { service, repository, libraries } = setup();
    repository.listForUser.mockResolvedValueOnce([]);
    await expect(service.overview(user, { includeHidden: true })).resolves.toMatchObject({ items: [] });
    expect(libraries.findAccessibleLibraryIds).not.toHaveBeenCalled();
    expect(repository.listForUser).toHaveBeenCalledWith(
      3,
      { retentionDays: 30 },
      expect.any(Number),
      expect.objectContaining({ includeHidden: true }),
    );
  });
});
