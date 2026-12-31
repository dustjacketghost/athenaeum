import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  DEFAULT_NEW_RELEASE_RETENTION_DAYS,
  NEW_RELEASE_DELIVERIES,
  NEW_RELEASE_FORMATS,
  type NewReleaseDelivery,
  type NewReleaseDetails,
  type NewReleaseFormat,
  type NewReleaseItem,
  type NewReleaseProviderIds,
  type NewReleaseRequestFormat,
  type NewReleaseRequestResult,
  type NewReleaseRetentionDays,
  type NewReleasesOverview,
  type NewReleasesServerSettings,
  type NewReleasesUserSettings,
  type FollowAllResult,
  type ReleaseFollow,
  type ReleaseFollowKind,
  type ReleaseFollowPage,
  Permission,
  type CreateReleaseFollowPayload,
  toRequestLanguage,
  type UpdateNewReleasesUserSettingsPayload,
} from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { discoveryWorkKey } from '../../common/text-match/discovery-work';
import { releaseWorkHash } from '../../common/text-match/discovery-work-hash';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { normalizePersonNameKey } from '../../common/utils/person-name.utils';
import type { DroppedFollow } from '../../db/schema';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { AuthService } from '../auth/auth.service';
import { BookRequestService } from '../book-request/book-request.service';
import { LibraryService } from '../library/library.service';
import { NewReleasesRepository, type FollowInput, type ListedReleaseRow, type ReleaseFollowRow } from './new-releases.repository';
import { otherReleaseCover, releaseCoverShape } from './release-cover';
import { mergeReleases, nameKey, type SourceRelease } from './release-merge';
import { formatsToRequest, pairRequestFor, requestFor, type RequestableRelease, type RequestExtras } from './release-request';
import { ReleaseSourcesService, type ReleaseTarget } from './release-sources.service';

const EVENT = 'new_releases.check';
const DEFAULT_FORMAT_KEY = 'new_releases_default_format';
const DEFAULT_DELIVERY_KEY = 'new_releases_default_delivery';
const LANGUAGE_KEY = 'new_releases_language';
const LANGUAGE_STRICT_KEY = 'new_releases_language_strict';
const DEFAULT_LANGUAGE = 'en';
/** A followed name is looked up again once its last look is this old. */
const RECHECK_DAYS = 7;
/** Names looked up per hourly run: about ten minutes of paced calls to the book sites. */
const TARGETS_PER_RUN = 60;
const LIST_LIMIT = 500;
const FOLLOW_ALL_PAGE = 1_000;
/** Fork: how many skipped names Follow all sends back to list; the rest are counted. */
const FOLLOW_ALL_SKIPPED_NAMES = 20;
/** Kept a while past the longest drop-off period, then deleted. */
const KEEP_RELEASED_DAYS = 120;
/** A release no source has reported for this long is gone from the sites. */
const STALE_DAYS = 60;
/** Requests filed on people's behalf per run, so a large backlog spreads over several runs. */
const AUTO_REQUESTS_PER_RUN = 100;
const AUTO_REQUEST_MAX_PAGES = 5;
/** A book that could not be requested for someone is not tried again for them for this long. */
const AUTO_REQUEST_RETRY_MS = 24 * 60 * 60 * 1000;
/** Lets a new follow get its first look soon, without starting a run per click. */
const KICK_DELAY_MS = 10_000;
/** A summary looked up for a book's card is looked up again once it is this old. */
const DETAILS_FRESH_MS = 7 * 24 * 60 * 60 * 1000;
/** Nothing found yet is asked again sooner, since sites fill a page in as the date nears. */
const EMPTY_DETAILS_FRESH_MS = 24 * 60 * 60 * 1000;

/** One request that now exists for a format, new or one the user joined. */
export interface FiledRequest {
  format: NewReleaseRequestFormat;
  requestId: number;
}

export interface FileRequestOptions {
  releaseId?: number;
  note?: string;
  /** Where every format should land, when the reader picked. */
  libraryId?: number;
}

function detailsOf({ description, narrators, durationSeconds }: NewReleaseDetails): NewReleaseDetails {
  return { description, narrators, durationSeconds };
}

function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Title forms a library book may be filed under: as given, and without a subtitle. */
function titleKeys(title: string): string[] {
  const base = title.trim().toLowerCase();
  const colon = base.indexOf(':');
  return [...new Set([base, colon > 0 ? base.slice(0, colon).trim() : base])].filter(Boolean);
}

function toFollow(row: ReleaseFollowRow): ReleaseFollow {
  return {
    id: row.id,
    kind: row.kind as ReleaseFollowKind,
    name: row.name,
    authorHint: row.authorHint,
    authorId: row.authorId,
    seriesId: row.seriesId,
    autoRequest: row.autoRequest,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Fork: the list's language filter as the server settings set it; "any" turns it off. */
export function languageFilterOf(server: NewReleasesServerSettings): { language: string | null; strictLanguage: boolean } {
  if (server.language === 'any') return { language: null, strictLanguage: false };
  return { language: server.language, strictLanguage: server.languageStrict };
}

/**
 * Fork: New Releases. People follow authors and series; a background check asks the book sites
 * what each followed name has coming out and keeps one shared list, and each person sees the part
 * of it their follows match.
 */
@Injectable()
export class NewReleasesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NewReleasesService.name);
  private running: Promise<void> | null = null;
  private kickTimer: NodeJS.Timeout | null = null;
  /** `userId:releaseId` pairs whose request failed, with when they may be tried again. */
  private readonly autoRequestRetryAt = new Map<string, number>();

  constructor(
    private readonly repository: NewReleasesRepository,
    private readonly sources: ReleaseSourcesService,
    private readonly appSettings: AppSettingsService,
    private readonly libraryService: LibraryService,
    private readonly bookRequests: BookRequestService,
    private readonly auth: AuthService,
  ) {}

  onApplicationBootstrap(): void {
    // Names followed while the server was down get their first look shortly after it starts.
    this.kick(60_000);
  }

  // ── Follows ─────────────────────────────────────────────

  async follow(
    user: RequestUser,
    input: Omit<CreateReleaseFollowPayload, 'authorId' | 'seriesId'> & { authorId?: number | null; seriesId?: number | null },
  ): Promise<ReleaseFollow> {
    const name = input.name.trim();
    const key = nameKey(name);
    if (!key) throw new BadRequestException('A follow needs a name');
    const isSeries = input.kind === 'series';
    const libraryAuthor =
      isSeries && input.seriesId
        ? await this.repository.findSeriesAuthor(input.seriesId, await this.libraryService.findAccessibleLibraryIds(user))
        : null;
    const follow: FollowInput = {
      kind: input.kind,
      name,
      nameKey: key,
      // A series not in the library yet has no author there, so the one it was found under is kept.
      authorHint: libraryAuthor ?? (isSeries ? input.author?.trim() || null : null),
      authorId: isSeries ? null : (input.authorId ?? null),
      seriesId: isSeries ? (input.seriesId ?? null) : null,
      ...(isSeries ? { autoRequest: input.autoRequest, hardcoverIds: input.hardcoverIds, audibleAsins: input.audibleAsins } : {}),
    };
    const row = await this.repository.insertFollow(user.id, follow);
    // Fork: following a name yourself undoes having unfollowed it, and an author's other names with it.
    await this.repository.clearUnfollows(user.id, input.kind, [key]);
    if (input.kind === 'author') {
      const linked = await this.repository.findLinkedAuthorNames({ userId: user.id, followId: row.id }, false);
      await this.repository.clearUnfollows(
        user.id,
        'author',
        linked.map((entry) => nameKey(entry.name)),
      );
      await this.followLinkedNames(user.id);
    }
    this.kick();
    return toFollow(row);
  }

  /** Requests the new books of one followed series for this user, or goes back to their New Releases setting. */
  async setAutoRequest(user: RequestUser, id: number, autoRequest: boolean): Promise<ReleaseFollow> {
    const row = await this.repository.setAutoRequest(user.id, id, autoRequest);
    if (!row) throw new NotFoundException('Follow not found');
    // Picks up books already listed, not only new finds.
    if (autoRequest) this.kick();
    return toFollow(row);
  }

  /** Whether this user follows a series, and whether their setting already requests every followed series' books. */
  async seriesFollowState(user: RequestUser, name: string): Promise<{ follow: ReleaseFollow | null; autoRequestsAllSeries: boolean }> {
    const [follow, settings, server] = await Promise.all([
      this.findFollow(user, 'series', name),
      this.repository.findUserSettings(user.id),
      this.serverSettings(),
    ]);
    const delivery = settings?.delivery ?? server.defaultDelivery;
    return { follow, autoRequestsAllSeries: delivery === 'request' || delivery === 'series' };
  }

  /** Fork: unfollowing an author unfollows the other names they go by too, or following one would bring it back. */
  async unfollow(user: RequestUser, id: number): Promise<void> {
    const row = await this.repository.findFollowById(user.id, id);
    if (!row) throw new NotFoundException('Follow not found');
    const kind = row.kind as ReleaseFollowKind;
    // Fork: remembered, so Follow all asks before following any of these again.
    const forgotten = [{ kind, name: row.name, nameKey: row.nameKey, authorId: row.authorId, seriesId: row.seriesId }];
    if (row.kind === 'author') {
      const linked = await this.repository.findLinkedAuthorNames({ userId: user.id, followId: id }, false);
      const keys = [...new Set(linked.map((entry) => nameKey(entry.name)).filter(Boolean))];
      await this.repository.deleteAuthorFollowsByKeys(
        user.id,
        keys.filter((key) => key !== row.nameKey),
      );
      for (const entry of linked) {
        const key = nameKey(entry.name);
        if (key && key !== row.nameKey) forgotten.push({ kind: 'author', name: entry.name, nameKey: key, authorId: entry.authorId, seriesId: null });
      }
    }
    if (!(await this.repository.deleteFollow(user.id, id))) throw new NotFoundException('Follow not found');
    await this.repository.recordUnfollows(user.id, forgotten);
  }

  /** Fork: stops following a series the user gave up on and keeps its books from being requested through its author. */
  async dropSeries(userId: number, name: string, seriesId: number): Promise<{ follow: DroppedFollow | null; wasUnfollowed: boolean }> {
    const key = nameKey(name);
    if (!key) return { follow: null, wasUnfollowed: false };
    const row = await this.repository.findFollow(userId, 'series', key);
    const wasUnfollowed = await this.repository.recordDroppedSeries(userId, { name, nameKey: key, seriesId });
    if (!row || !(await this.repository.deleteFollow(userId, row.id))) return { follow: null, wasUnfollowed };
    const { authorHint, autoRequest, hardcoverIds, audibleAsins } = row;
    return { follow: { name: row.name, authorHint, autoRequest, hardcoverIds, audibleAsins }, wasUnfollowed };
  }

  /** Fork: takes back `dropSeries`, given what it answered. */
  async undropSeries(userId: number, name: string, seriesId: number, follow: DroppedFollow | null, wasUnfollowed: boolean): Promise<void> {
    const key = nameKey(name);
    if (!key) return;
    if (follow) await this.repository.insertFollow(userId, { kind: 'series', nameKey: key, authorId: null, seriesId, ...follow });
    if (follow || !wasUnfollowed) await this.repository.clearUnfollows(userId, 'series', [key]);
    else await this.repository.allowSeriesRequests(userId, key);
  }

  /**
   * Fork: follows the pen names, the people behind them and the other spellings of authors already
   * followed, so a book out under any of their names is found. Names linked after the follow are
   * picked up here too: it runs on a follow, on opening New Releases and before each check.
   */
  async followLinkedNames(userId?: number): Promise<number> {
    const linked = await this.repository.findLinkedAuthorNames(userId === undefined ? {} : { userId }, true);
    const byUser = new Map<number, FollowInput[]>();
    for (const entry of linked) {
      const key = nameKey(entry.name);
      if (!key) continue;
      const inputs = byUser.get(entry.userId) ?? [];
      inputs.push({ kind: 'author', name: entry.name, nameKey: key, authorHint: null, authorId: entry.authorId, seriesId: null });
      byUser.set(entry.userId, inputs);
    }
    let added = 0;
    for (const [id, inputs] of byUser) {
      // Fork: a name the user unfollowed stays unfollowed, even as another name of a followed author.
      const unfollowed = await this.repository.findUnfollowedKeys(
        id,
        'author',
        inputs.map((input) => input.nameKey),
      );
      added += await this.repository.insertFollowsIfMissing(
        id,
        inputs.filter((input) => !unfollowed.has(input.nameKey)),
      );
    }
    if (added > 0) this.logger.log(`[new_releases.follow_linked_names] [end] userId=${userId ?? 'all'} added=${added} - other names followed`);
    return added;
  }

  async findFollow(user: RequestUser, kind: ReleaseFollowKind, name: string): Promise<ReleaseFollow | null> {
    const key = nameKey(name);
    if (!key) return null;
    const row = await this.repository.findFollow(user.id, kind, key);
    return row ? toFollow(row) : null;
  }

  async listFollows(
    user: RequestUser,
    query: { kind?: ReleaseFollowKind; search?: string; offset?: number; limit?: number },
  ): Promise<ReleaseFollowPage> {
    const page = await this.repository.listFollows(
      user.id,
      query.kind ?? null,
      query.search?.trim() || null,
      Math.max(0, query.offset ?? 0),
      Math.min(200, Math.max(1, query.limit ?? 50)),
    );
    return { items: page.items.map(toFollow), total: page.total };
  }

  /**
   * Follows every author, or every series, in the libraries this user can see. Walks them a page at
   * a time so a large library never sits in memory, and skips names already followed.
   */
  /**
   * Fork: names the user unfollowed are skipped and reported back, so the page can ask before
   * following them again; `includeUnfollowed` follows them too and forgets the unfollow.
   */
  async followAll(user: RequestUser, kind: ReleaseFollowKind, includeUnfollowed = false): Promise<FollowAllResult> {
    const startedAt = Date.now();
    const libraryIds = await this.libraryService.findAccessibleLibraryIds(user);
    this.logger.log(
      `[new_releases.follow_all] [start] userId=${user.id} kind=${kind} libraries=${libraryIds.length} includeUnfollowed=${includeUnfollowed} - following everything`,
    );
    let added = 0;
    let skipped = 0;
    const skippedNames: string[] = [];
    let afterId = 0;
    try {
      for (;;) {
        const page =
          kind === 'author'
            ? (await this.repository.findLibraryAuthorsPage(libraryIds, afterId, FOLLOW_ALL_PAGE)).map((row) => ({
                id: row.id,
                input: { kind, name: row.name, nameKey: nameKey(row.name), authorHint: null, authorId: row.id, seriesId: null } as FollowInput,
              }))
            : (await this.repository.findLibrarySeriesPage(libraryIds, afterId, FOLLOW_ALL_PAGE)).map((row) => ({
                id: row.id,
                input: {
                  kind,
                  name: row.name,
                  nameKey: nameKey(row.name),
                  authorHint: row.author_hint,
                  authorId: null,
                  seriesId: row.id,
                } as FollowInput,
              }));
        if (page.length === 0) break;
        afterId = page[page.length - 1]!.id;
        const inputs = page.map((entry) => entry.input).filter((input) => input.nameKey);
        const unfollowed = await this.repository.findUnfollowedKeys(
          user.id,
          kind,
          inputs.map((input) => input.nameKey),
        );
        if (includeUnfollowed) {
          await this.repository.clearUnfollows(user.id, kind, [...unfollowed]);
          added += await this.repository.insertFollowsIfMissing(user.id, inputs);
          continue;
        }
        const seen = new Set<string>();
        for (const input of inputs) {
          if (!unfollowed.has(input.nameKey) || seen.has(input.nameKey)) continue;
          seen.add(input.nameKey);
          skipped++;
          if (skippedNames.length < FOLLOW_ALL_SKIPPED_NAMES) skippedNames.push(input.name);
        }
        added += await this.repository.insertFollowsIfMissing(
          user.id,
          inputs.filter((input) => !unfollowed.has(input.nameKey)),
        );
      }
    } catch (error) {
      this.logger.error(
        `[new_releases.follow_all] [fail] userId=${user.id} kind=${kind} durationMs=${Date.now() - startedAt} added=${added} errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - follow all stopped`,
      );
      throw error;
    }
    this.logger.log(
      `[new_releases.follow_all] [end] userId=${user.id} kind=${kind} durationMs=${Date.now() - startedAt} added=${added} skippedUnfollowed=${skipped} - followed everything`,
    );
    if (added > 0) this.kick();
    return { added, skipped, skippedNames };
  }

  // ── The list ────────────────────────────────────────────

  async overview(user: RequestUser, options: { includeHidden?: boolean } = {}): Promise<NewReleasesOverview> {
    if ((await this.followLinkedNames(user.id)) > 0) this.kick();
    const [server, userSettings, followCounts, sources, lastCheckedAt, pendingChecks] = await Promise.all([
      this.serverSettings(),
      this.repository.findUserSettings(user.id),
      this.repository.countFollows(user.id),
      this.sources.status(),
      this.repository.lastCheckedAt(user.id),
      this.repository.countUncheckedFollows(user.id),
    ]);
    const retentionDays = (userSettings?.retentionDays ?? DEFAULT_NEW_RELEASE_RETENTION_DAYS) as NewReleaseRetentionDays;
    const delivery = (userSettings?.delivery as NewReleaseDelivery | null) ?? null;
    const listed = await this.repository.listForUser(user.id, { retentionDays }, LIST_LIMIT, {
      includeHidden: options.includeHidden === true,
      ...languageFilterOf(server),
    });
    const rows = await this.withDiscoverHidden(user.id, listed, options.includeHidden === true);
    const links = await this.libraryLinksFor(user, rows);
    const items: NewReleaseItem[] = rows.map((row) => ({
      id: row.id,
      title: row.title,
      authors: row.authors,
      seriesName: row.seriesName,
      seriesIndex: row.seriesIndex,
      coverUrl: row.coverUrl,
      ebookDate: row.ebookDate,
      audiobookDate: row.audiobookDate,
      releaseDate: row.releaseDate!,
      matchedFollows: row.matchedFollows,
      state: row.state,
      authorLinks: row.authors.map((name) => ({ name, authorId: links.authors.get(normalizePersonNameKey(name) ?? '') ?? null })),
      seriesId: row.seriesName ? (links.series.get(row.seriesName.toLowerCase()) ?? null) : null,
      providerIds: providerIdsOf(row.sources),
      isbn13: row.isbn13,
      coverShape: releaseCoverShape(row.coverUrl),
      otherCoverUrl: otherReleaseCover(row.coverUrl, row.sources),
      workKey: discoveryWorkKey(row.title, row.authors[0] ?? ''),
    }));
    return {
      items,
      followCounts,
      sources,
      server,
      user: { delivery, retentionDays },
      effectiveDelivery: delivery ?? server.defaultDelivery,
      lastCheckedAt: lastCheckedAt?.toISOString() ?? null,
      checking: this.running !== null,
      pendingChecks,
    };
  }

  /** Fork: the library authors and series a page of releases names, for links. One query each. */
  private async libraryLinksFor(user: RequestUser, rows: { authors: string[]; seriesName: string | null }[]) {
    const authorKeys = [
      ...new Set(rows.flatMap((row) => row.authors.map((name) => normalizePersonNameKey(name)).filter((key): key is string => !!key))),
    ];
    const seriesNames = rows.map((row) => row.seriesName).filter((name): name is string => !!name);
    if (authorKeys.length === 0 && seriesNames.length === 0) return { authors: new Map<string, number>(), series: new Map<string, number>() };
    const libraryIds = await this.libraryService.findAccessibleLibraryIds(user);
    return this.repository.findLibraryLinks(authorKeys, seriesNames, libraryIds);
  }

  /** A book hidden on Discover's For you shelf is hidden here too. */
  private async withDiscoverHidden(userId: number, rows: ListedReleaseRow[], includeHidden: boolean): Promise<ListedReleaseRow[]> {
    const hashes = rows.map(releaseWorkHash);
    const hidden = await this.repository.findDismissedWorks(userId, hashes);
    if (hidden.size === 0) return rows;
    if (!includeHidden) return rows.filter((_, index) => !hidden.has(hashes[index]!));
    return rows.map((row, index) => (hidden.has(hashes[index]!) && row.state === null ? { ...row, state: 'dismissed' } : row));
  }

  /** Hides a book on both of Discover's shelves, or shows it again on both. */
  async setState(user: RequestUser, releaseId: number, state: 'dismissed' | null): Promise<void> {
    const release = await this.repository.findReleaseById(releaseId);
    if (!release) throw new NotFoundException('Release not found');
    await this.repository.setUserState(user.id, releaseId, state, releaseWorkHash(release));
  }

  /** The books this user hid on Coming soon, by the hash Discover knows them under. */
  async dismissedReleases(userId: number): Promise<{ id: number; workHash: string }[]> {
    const releases = await this.repository.findDismissedReleases(userId);
    return releases.map((release) => ({ id: release.id, workHash: releaseWorkHash(release) }));
  }

  /** Shows a book hidden under this hash again on both of Discover's shelves. */
  async showWork(userId: number, workHash: string): Promise<void> {
    const matching = (await this.dismissedReleases(userId)).filter((release) => release.workHash === workHash);
    for (const { id } of matching) await this.repository.setUserState(userId, id, null, workHash);
  }

  /**
   * The summary, narrators and length for a book's card. Looked up when the card opens rather than
   * for every book found, then kept for everybody.
   */
  async details(releaseId: number, now: number = Date.now()): Promise<NewReleaseDetails> {
    const release = await this.repository.findReleaseById(releaseId);
    if (!release) throw new NotFoundException('Release not found');
    const kept = release.details;
    if (kept && now - Date.parse(kept.checkedAt) < (kept.description ? DETAILS_FRESH_MS : EMPTY_DETAILS_FRESH_MS)) return detailsOf(kept);
    const startedAt = Date.now();
    const { details, failed } = await this.sources.details(providerIdsOf(release.sources));
    // A site that could not answer never replaces what an earlier look found, and is asked again within a day.
    if (failed && !details.description) return kept ? detailsOf(kept) : details;
    if (failed && kept) {
      if (details.narrators.length === 0) details.narrators = kept.narrators;
      details.durationSeconds ??= kept.durationSeconds;
    }
    const checkedAt = failed ? now - DETAILS_FRESH_MS + EMPTY_DETAILS_FRESH_MS : now;
    await this.repository.saveDetails(releaseId, { ...details, checkedAt: new Date(checkedAt).toISOString() });
    this.logger.log(
      `[new_releases.details] [end] releaseId=${releaseId} durationMs=${Date.now() - startedAt} hasDescription=${details.description !== null} narrators=${details.narrators.length} - book details looked up`,
    );
    return details;
  }

  async updateUserSettings(user: RequestUser, settings: UpdateNewReleasesUserSettingsPayload): Promise<NewReleasesUserSettings> {
    await this.repository.saveUserSettings(user.id, settings);
    const saved = await this.repository.findUserSettings(user.id);
    // Switching to having books requested picks up what is already listed, not only new finds.
    if (settings.delivery === 'request' || settings.delivery === 'series') this.kick();
    return {
      delivery: (saved?.delivery as NewReleaseDelivery | null) ?? null,
      retentionDays: (saved?.retentionDays ?? DEFAULT_NEW_RELEASE_RETENTION_DAYS) as NewReleaseRetentionDays,
    };
  }

  async updateServerSettings(settings: NewReleasesServerSettings): Promise<NewReleasesServerSettings> {
    await this.appSettings.setValue(DEFAULT_FORMAT_KEY, settings.defaultFormat);
    if (settings.language !== undefined) await this.appSettings.setValue(LANGUAGE_KEY, settings.language);
    if (settings.languageStrict !== undefined) await this.appSettings.setValue(LANGUAGE_STRICT_KEY, String(settings.languageStrict));
    await this.appSettings.setValue(DEFAULT_DELIVERY_KEY, settings.defaultDelivery);
    if (settings.defaultDelivery === 'request' || settings.defaultDelivery === 'series') this.kick();
    return this.serverSettings();
  }

  // ── Requests ────────────────────────────────────────────

  /** Files requests for one listed book, in the formats asked for, as the request form would. */
  async requestRelease(user: RequestUser, releaseId: number, formats?: NewReleaseRequestFormat[]): Promise<NewReleaseRequestResult> {
    const release = await this.repository.findReleaseById(releaseId);
    if (!release) throw new NotFoundException('Release not found');
    const wanted = formats ? [...new Set(formats)] : await this.defaultRequestFormats();
    if (wanted.length === 0) throw new BadRequestException('Pick a format to request');
    const filed = await this.fileRequests(user, release, wanted);
    if (filed.length === 0) throw new ConflictException('The request could not be filed');
    return { requested: filed.map(({ format }) => format), requestIds: filed.map(({ requestId }) => requestId) };
  }

  private async fileRequests(
    user: RequestUser,
    release: NonNullable<Awaited<ReturnType<NewReleasesRepository['findReleaseById']>>>,
    formats: NewReleaseRequestFormat[],
  ): Promise<FiledRequest[]> {
    const filed = await this.fileFromDiscover(user, release, formats, { releaseId: release.id });
    if (filed.length > 0) await this.repository.setRequested(user.id, release.id);
    return filed;
  }

  recordFromDiscover(user: RequestUser, requestIds: number[]): Promise<void> {
    return this.repository.recordDiscoverRequests(user.id, requestIds);
  }

  /** Files requests and lists them under Requested books in Discover's settings. */
  async fileFromDiscover(
    user: RequestUser,
    release: RequestableRelease,
    formats: NewReleaseRequestFormat[],
    options: FileRequestOptions = {},
  ): Promise<FiledRequest[]> {
    const filed = await this.file(user, release, formats, options);
    await this.repository.recordDiscoverRequests(
      user.id,
      filed.map(({ requestId }) => requestId),
    );
    return filed;
  }

  /**
   * Files requests for one book in the formats given, as the request form would. Fork: shared by
   * New Releases and the series pop-up, which files books that are not in the New Releases list.
   */
  async fileRequestsFor(
    user: RequestUser,
    release: RequestableRelease,
    formats: NewReleaseRequestFormat[],
    options: FileRequestOptions = {},
  ): Promise<NewReleaseRequestFormat[]> {
    return (await this.file(user, release, formats, options)).map(({ format }) => format);
  }

  /** The language and libraries the request form would have started on for this user. */
  private async requestExtras(user: RequestUser, formats: NewReleaseRequestFormat[], options: FileRequestOptions): Promise<RequestExtras> {
    const [server, libraries] = await Promise.all([this.serverSettings(), this.librariesFor(user, formats, options.libraryId)]);
    return { note: options.note, language: languageFilterOf(server).language, libraries };
  }

  /**
   * The library each format has to name: the one given, or the only one this user has when the server
   * sets no default for the format. A format left out uses the server's default, or has nowhere to go.
   */
  private async librariesFor(
    user: RequestUser,
    formats: NewReleaseRequestFormat[],
    libraryId?: number,
  ): Promise<Partial<Record<NewReleaseRequestFormat, number>>> {
    if (libraryId !== undefined) return Object.fromEntries(formats.map((format) => [format, libraryId]));
    const defaults = await this.bookRequests.getDefaultDestinations();
    const unplaced = formats.filter((format) => defaults[format].libraryId === null);
    if (unplaced.length === 0) return {};
    const [only, ...others] = await this.libraryService.findAccessibleLibraryIds(user);
    return only === undefined || others.length > 0 ? {} : Object.fromEntries(unplaced.map((format) => [format, only]));
  }

  /** Whether every format would land somewhere without the reader picking a library. */
  async hasDestination(user: RequestUser, formats: NewReleaseRequestFormat[]): Promise<boolean> {
    const [defaults, named] = await Promise.all([this.bookRequests.getDefaultDestinations(), this.librariesFor(user, formats)]);
    return formats.every((format) => defaults[format].libraryId !== null || named[format] !== undefined);
  }

  /** What one click asks for: the default format for requests, or New Releases' own when that is not set. */
  async defaultRequestFormats(): Promise<NewReleaseRequestFormat[]> {
    const [policy, server] = await Promise.all([this.bookRequests.getFormatPolicy(), this.serverSettings()]);
    if (policy.defaultFormat === 'pair') return ['ebook', 'audiobook'];
    return policy.defaultFormat ? [policy.defaultFormat] : formatsToRequest(server.defaultFormat);
  }

  private async file(
    user: RequestUser,
    release: RequestableRelease,
    formats: NewReleaseRequestFormat[],
    options: FileRequestOptions,
  ): Promise<FiledRequest[]> {
    const extras = await this.requestExtras(user, formats, options);
    const ref = options.releaseId !== undefined ? `releaseId=${options.releaseId}` : `title="${sanitizeLogValue(release.title)}"`;
    // Fork. Both formats go in as one paired request, as the request form files "both", so the two halves
    // show as one request and the second lands beside the first. If the pair is refused, each format is
    // tried on its own below, so a refusal of one still files the other.
    if (formats.includes('ebook') && formats.includes('audiobook')) {
      try {
        const pair = pairRequestFor(release, extras);
        const made = await this.bookRequests.submitPair(pair.work, user, pair.halves);
        return [
          { format: 'ebook', requestId: made.ebook.request.id },
          { format: 'audiobook', requestId: made.audiobook.request.id },
        ];
      } catch (error) {
        this.logger.warn(
          `[new_releases.request] [fail] userId=${user.id} ${ref} format=pair errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - could not file a paired request, filing each format`,
        );
      }
    }
    const requested: FiledRequest[] = [];
    for (const format of formats) {
      // One at a time rather than as a pair, so a refusal of one format still files the other.
      try {
        const { request } = await this.bookRequests.submit(requestFor(release, format, extras), user);
        requested.push({ format, requestId: request.id });
      } catch (error) {
        this.logger.warn(
          `[new_releases.request] [fail] userId=${user.id} ${ref} format=${format} errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - could not file a request`,
        );
        if (formats.length === 1) throw error;
      }
    }
    return requested;
  }

  /**
   * Files requests for people who chose to have new releases requested for them. Each book is
   * requested once per person; one that fails is left for a day before it is tried again.
   */
  async autoRequest(now: number = Date.now()): Promise<{ filed: number; failed: number }> {
    const server = await this.serverSettings();
    const filter = languageFilterOf(server);
    const pending = await this.findAutoRequestsToTry(server.defaultDelivery, { language: filter.language, strict: filter.strictLanguage }, now);
    let filed = 0;
    let failed = 0;
    const users = new Map<number, RequestUser | null>();
    for (const { userId, releaseId } of pending) {
      const key = `${userId}:${releaseId}`;
      if (!users.has(userId)) users.set(userId, await this.auth.findActingUser(userId));
      const user = users.get(userId);
      const allowed =
        !!user &&
        (user.isSuperuser || (user.permissions.includes(Permission.NewReleasesAccess) && user.permissions.includes(Permission.BookRequestAccess)));
      const release = allowed ? await this.repository.findReleaseById(releaseId) : null;
      const formats = release ? formatsToRequest(server.defaultFormat) : [];
      const hidden = release ? (await this.repository.findDismissedWorks(userId, [releaseWorkHash(release)])).size > 0 : false;
      if (!user || !release || hidden || formats.length === 0) {
        this.autoRequestRetryAt.set(key, now + AUTO_REQUEST_RETRY_MS);
        continue;
      }
      try {
        const requested = await this.fileRequests(user, release, formats);
        if (requested.length > 0) filed += 1;
        else this.autoRequestRetryAt.set(key, now + AUTO_REQUEST_RETRY_MS);
      } catch {
        failed += 1;
        this.autoRequestRetryAt.set(key, now + AUTO_REQUEST_RETRY_MS);
      }
    }
    if (pending.length > 0) {
      this.logger.log(
        `[new_releases.auto_request] [end] pending=${pending.length} filed=${filed} failed=${failed} - requested new releases for people who asked`,
      );
    }
    return { filed, failed };
  }

  /** Reads past rows still waiting to be retried, so ones that keep failing cannot hold up the rest. */
  private async findAutoRequestsToTry(
    defaultDelivery: string,
    language: { language: string | null; strict: boolean },
    now: number,
  ): Promise<{ userId: number; releaseId: number }[]> {
    // Keyed, because a row can shift onto the next page when the list changes between two reads.
    const toTry = new Map<string, { userId: number; releaseId: number }>();
    for (let page = 0; page < AUTO_REQUEST_MAX_PAGES && toTry.size < AUTO_REQUESTS_PER_RUN; page++) {
      const rows = await this.repository.findPendingAutoRequests(defaultDelivery, AUTO_REQUESTS_PER_RUN, language, page * AUTO_REQUESTS_PER_RUN);
      for (const row of rows) {
        const key = `${row.userId}:${row.releaseId}`;
        if ((this.autoRequestRetryAt.get(key) ?? 0) <= now) toTry.set(key, row);
      }
      if (rows.length < AUTO_REQUESTS_PER_RUN) break;
    }
    return [...toTry.values()].slice(0, AUTO_REQUESTS_PER_RUN);
  }

  async serverSettings(): Promise<NewReleasesServerSettings> {
    const values = await this.appSettings.getValues([DEFAULT_FORMAT_KEY, DEFAULT_DELIVERY_KEY, LANGUAGE_KEY, LANGUAGE_STRICT_KEY]);
    const format = values.get(DEFAULT_FORMAT_KEY);
    const delivery = values.get(DEFAULT_DELIVERY_KEY);
    const language = values.get(LANGUAGE_KEY);
    return {
      language: language === 'any' ? 'any' : (toRequestLanguage(language) ?? DEFAULT_LANGUAGE),
      languageStrict: values.get(LANGUAGE_STRICT_KEY) === 'true',
      defaultFormat: (NEW_RELEASE_FORMATS as readonly string[]).includes(format ?? '') ? (format as NewReleaseFormat) : 'both',
      defaultDelivery: (NEW_RELEASE_DELIVERIES as readonly string[]).includes(delivery ?? '') ? (delivery as NewReleaseDelivery) : 'suggest',
    };
  }

  // ── The check ───────────────────────────────────────────

  /** Starts a check soon unless one is running or already queued. */
  kick(delayMs: number = KICK_DELAY_MS): void {
    if (this.running || this.kickTimer) return;
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null;
      void this.runChecks();
    }, delayMs);
    this.kickTimer.unref();
  }

  /** Hourly: looks up the names that are due, a bounded batch at a time. */
  @Cron('0 41 * * * *')
  async runScheduled(): Promise<void> {
    await this.runChecks();
  }

  /** Resolves when the check in progress, if any, has ended. For tests. */
  async whenIdle(): Promise<void> {
    await this.running;
  }

  runChecks(limit: number = TARGETS_PER_RUN): Promise<void> {
    if (this.running) return this.running;
    this.running = this.checkDue(limit).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async checkDue(limit: number): Promise<void> {
    const startedAt = Date.now();
    await this.followLinkedNames();
    const sourceStatus = await this.sources.status();
    const anySource = sourceStatus.hardcover || sourceStatus.audible || sourceStatus.google;
    const targets = anySource ? await this.repository.findDueTargets(RECHECK_DAYS, limit) : [];
    if (targets.length === 0) {
      await this.autoRequestSafely();
      return;
    }

    this.logger.log(`[${EVENT}] [start] targets=${targets.length} - looking up followed authors and series`);
    let found = 0;
    let failed = 0;
    for (const target of targets) {
      try {
        found += await this.checkTarget(target);
      } catch (error) {
        failed += 1;
        this.logger.warn(
          `[${EVENT}] [fail] kind=${target.kind} name="${sanitizeLogValue(target.name)}" errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - one name failed, carrying on`,
        );
      }
    }
    const pruned = await this.repository.pruneReleases(KEEP_RELEASED_DAYS, STALE_DAYS);
    await this.autoRequestSafely();
    this.logger.log(
      `[${EVENT}] [end] durationMs=${Date.now() - startedAt} targets=${targets.length} found=${found} failed=${failed} pruned=${pruned} - lookups done`,
    );
  }

  private async autoRequestSafely(): Promise<void> {
    try {
      await this.autoRequest();
    } catch (error) {
      this.logger.error(
        `[new_releases.auto_request] [fail] errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - requesting new releases stopped`,
      );
    }
  }

  /** Ids to find a followed series by: its library books' first, then the ones kept when it was followed. */
  private async seriesSiteIds(key: string, authorHint: string | null): Promise<[string[], string[]]> {
    const [audible, hardcover, kept] = await Promise.all([
      this.repository.findSeriesAudibleAsins(key),
      this.repository.findSeriesHardcoverIds(key),
      this.repository.findFollowSiteIds(key, authorHint),
    ]);
    return [[...new Set([...audible, ...kept.audibleAsins])], [...new Set([...hardcover, ...kept.hardcoverIds])]];
  }

  /** Looks up one followed name and saves what it finds. Returns how many books have a date. */
  async checkTarget(target: ReleaseTarget, today: string = todayIso()): Promise<number> {
    const [audibleAsins, hardcoverIds] = target.kind === 'series' ? await this.seriesSiteIds(target.nameKey, target.authorHint) : [[], []];
    const { releases, failedSources, attempted } = await this.sources.lookup({ ...target, audibleAsins, hardcoverIds }, today);
    const merged = mergeReleases(releases, today);
    const existing = new Map(
      (await this.repository.findReleasesByWorkKeys(merged.map((release) => release.workKey))).map((row) => [row.workKey, row]),
    );

    let dated = 0;
    for (const release of merged) {
      // Reports saved earlier from other names count too, so a date two lookups agree on is confirmed.
      const earlier = ((existing.get(release.workKey)?.sources as SourceRelease[] | undefined) ?? []).filter(
        (report) => !release.sources.some((fresh) => fresh.source === report.source && fresh.sourceId === report.sourceId),
      );
      const [combined] = mergeReleases([...release.sources, ...earlier], today);
      if (!combined) continue;
      const owned = await this.repository.findOwnedBookId(titleKeys(combined.title), combined.authors);
      await this.repository.upsertRelease(combined, owned);
      if (combined.releaseDate) dated += 1;
    }
    // A name every source failed on is left due, so it is tried again next hour.
    if (failedSources.length < attempted) await this.repository.recordCheck(target, dated);
    return dated;
  }
}

/** Fork: the page ids for a release on the sites that reported it, from what each source stored. */
export function providerIdsOf(sources: unknown): NewReleaseProviderIds {
  const ids: NewReleaseProviderIds = {};
  if (!Array.isArray(sources)) return ids;
  for (const source of sources as Partial<SourceRelease>[]) {
    if (source.source === 'hardcover') {
      if (source.slug && !ids.hardcover) ids.hardcover = source.slug;
      if (source.mediaKind === 'ebook' && source.asin && !ids.amazon) ids.amazon = source.asin;
      if (source.mediaKind === 'audiobook' && source.asin && !ids.audible) ids.audible = source.asin;
    } else if (source.source === 'audible' && source.sourceId && !ids.audible) {
      ids.audible = source.sourceId;
    } else if (source.source === 'google' && source.sourceId && !ids.google) {
      ids.google = source.sourceId;
    }
  }
  return ids;
}
