import { BadRequestException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  Permission,
  isBookRequestMediaKind,
  isCancellableBookRequestStatus,
  type BookRequestStatus,
  type DiscoverCancelRequestsResult,
  type DiscoverHiddenBook,
  type DiscoverHiddenBooksPage,
  type DiscoverRequestPayload,
  type DiscoverRequestResult,
  type DiscoverRequestedBook,
  type DiscoverRequestedPage,
  type NewReleaseRequestFormat,
} from '@bookorbit/types';

import { discoveryWorkKey } from '../../common/text-match/discovery-work';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { BookRequestService } from '../book-request/book-request.service';
import { LibraryService } from '../library/library.service';
import { NewReleasesService } from '../new-releases/new-releases.service';
import { releaseCoverShape } from '../new-releases/release-cover';
import type { SourceRelease } from '../new-releases/release-merge';
import type { RequestableRelease } from '../new-releases/release-request';
import { DiscoverHubRepository, type HiddenRow, type HiddenSources } from './discover-hub.repository';
import { DiscoverRepository } from './discover.repository';
import { DiscoverService } from './discover.service';
import { coverOrigin, storeWork } from './discover-works';

const PAGE = 50;
const WORK_KEY = /^work:([a-f0-9]{64})$/;
const RELEASE_KEY = /^release:(\d{1,9})$/;

type RequestedRow = Awaited<ReturnType<DiscoverHubRepository['requested']>>[number];

function may(user: RequestUser, permission: Permission): boolean {
  return user.isSuperuser || user.permissions.includes(permission);
}

/** What the reader is told when a request was refused: the server's own code for it, when it has one. */
function refusalOf(error: unknown): string | null {
  if (!(error instanceof HttpException) || error.getStatus() >= 500) return null;
  const body = error.getResponse();
  const code = typeof body === 'object' ? (body as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : 'REQUEST_REFUSED';
}

/**
 * Fork: what Discover's two shelves share: asking for a suggestion in one step, the recent requests
 * made there, and one list of hidden books.
 */
@Injectable()
export class DiscoverHubService {
  private readonly logger = new Logger(DiscoverHubService.name);

  constructor(
    private readonly repository: DiscoverHubRepository,
    private readonly discover: DiscoverService,
    private readonly discoverRepository: DiscoverRepository,
    private readonly newReleases: NewReleasesService,
    private readonly bookRequests: BookRequestService,
    private readonly libraries: LibraryService,
  ) {}

  /** Files a suggestion as it stands, or says what the reader has to pick first. */
  async request(user: RequestUser, { work, formats, libraryId, releaseDate }: DiscoverRequestPayload): Promise<DiscoverRequestResult> {
    await this.discover.requireAccess(user);
    const stored = storeWork(work);
    if (!stored) throw new BadRequestException('The suggestion names no known site');
    const wanted = formats?.length ? [...new Set(formats)] : await this.newReleases.defaultRequestFormats();
    if (libraryId === undefined && !(await this.newReleases.hasDestination(user, wanted))) {
      return this.choose(user, wanted, 'SUBMIT_DESTINATION_REQUIRED');
    }
    const audible = stored.links.find((link) => link.source === 'audible')?.id;
    const index = Number.parseFloat(stored.seriesIndex ?? '');
    const release: RequestableRelease = {
      title: stored.title.slice(0, 500),
      authors: stored.authors.map((name) => name.slice(0, 255)),
      seriesName: stored.seriesName ?? null,
      seriesIndex: Number.isFinite(index) ? index : null,
      isbn13: null,
      coverUrl: coverOrigin(stored.coverUrl),
      ebookDate: null,
      // The date is the audiobook store's own; an ebook may come out on another day.
      audiobookDate: audible ? (releaseDate ?? null) : null,
      sources: audible ? ([{ source: 'audible', sourceId: audible, mediaKind: 'audiobook', asin: audible }] as SourceRelease[]) : [],
    };
    try {
      const filed = await this.newReleases.fileFromDiscover(user, release, wanted, { libraryId });
      if (filed.length === 0) return await this.choose(user, wanted, 'REQUEST_REFUSED');
      return { outcome: 'requested', requested: filed.map(({ format }) => format), requestIds: filed.map(({ requestId }) => requestId) };
    } catch (error) {
      const reason = refusalOf(error);
      if (!reason) throw error;
      return this.choose(user, wanted, reason);
    }
  }

  private async choose(user: RequestUser, formats: NewReleaseRequestFormat[], reason: string): Promise<DiscoverRequestResult> {
    const libraries = await this.libraries.findAll(user);
    return { outcome: 'choose', reason, formats, libraries: libraries.map(({ id, name }) => ({ id, name })) };
  }

  async requested(user: RequestUser, offset = 0): Promise<DiscoverRequestedPage> {
    const books = this.groupRequested(await this.repository.requested(user.id), user);
    return {
      books: books.slice(offset, offset + PAGE),
      total: books.length,
      nextOffset: books.length > offset + PAGE ? offset + PAGE : undefined,
    };
  }

  /** An ebook and audiobook asked for together are one book on the list. */
  private groupRequested(rows: RequestedRow[], user: RequestUser): DiscoverRequestedBook[] {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const listed = new Set<number>();
    const books: DiscoverRequestedBook[] = [];
    for (const row of rows) {
      if (listed.has(row.id)) continue;
      const companion = row.companionRequestId === null ? undefined : byId.get(row.companionRequestId);
      const both = companion && !listed.has(companion.id) ? [row, companion] : [row];
      for (const { id } of both) listed.add(id);
      const requests = both.flatMap(({ id, mediaKind, status, userId, fulfillerUserId }) =>
        isBookRequestMediaKind(mediaKind)
          ? [
              {
                id,
                mediaKind,
                status: status as BookRequestStatus,
                canCancel:
                  isCancellableBookRequestStatus(status as BookRequestStatus) &&
                  // Somebody else's request can be left instead, unless this reader took it on.
                  (userId === user.id || fulfillerUserId !== user.id),
              },
            ]
          : [],
      );
      if (requests.length === 0) continue;
      books.push({
        title: row.title,
        authors: row.authors,
        seriesName: row.seriesName,
        seriesIndex: row.seriesIndex,
        coverUrl: row.coverUrl ?? companion?.coverUrl ?? null,
        requestedAt: row.requestedAt.toISOString(),
        requests: requests.sort((a, b) => Number(a.mediaKind === 'audiobook') - Number(b.mediaKind === 'audiobook')),
      });
    }
    return books;
  }

  /** Cancels the reader's own requests, and leaves one somebody else made. For Cancel and for Undo. */
  async cancel(user: RequestUser, requestIds: number[]): Promise<DiscoverCancelRequestsResult> {
    const result: DiscoverCancelRequestsResult = { cancelled: [], failed: [] };
    for (const id of new Set(requestIds)) {
      try {
        const request = await this.bookRequests.getOne(id, user);
        if (request.userId === user.id) await this.bookRequests.cancel(id, user);
        else await this.bookRequests.unsubscribe(id, user);
        result.cancelled.push(id);
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        result.failed.push(id);
        this.logger.warn(
          `[discover.cancel_request] [fail] requestId=${id} userId=${user.id} errorClass=${error.name} error="${sanitizeLogValue(error.message)}" - could not cancel`,
        );
      }
    }
    await this.repository.forgetRequests(user.id, result.cancelled);
    return result;
  }

  /** Lists requests the reader filed with the request form on a Discover card, as one-click ones are. */
  async record(user: RequestUser, requestIds: number[]): Promise<void> {
    // Fails for a request the reader may not see, before anything is kept.
    for (const id of new Set(requestIds)) await this.bookRequests.getOne(id, user);
    await this.newReleases.recordFromDiscover(user, [...new Set(requestIds)]);
  }

  /** Each shelf's hidden books are listed only for somebody who may open that shelf. */
  private async hiddenSources(user: RequestUser): Promise<HiddenSources> {
    const releases = may(user, Permission.NewReleasesAccess);
    if (!may(user, Permission.DiscoverExternal)) return { works: false, releases };
    try {
      await this.discover.requireAccess(user);
      return { works: true, releases };
    } catch (error) {
      if (error instanceof ForbiddenException) return { works: false, releases };
      throw error;
    }
  }

  async hidden(user: RequestUser, offset = 0): Promise<DiscoverHiddenBooksPage> {
    const { rows, total } = await this.repository.hidden(user.id, await this.hiddenSources(user), offset, PAGE);
    return { books: rows.flatMap((row) => hiddenBook(row) ?? []), total, nextOffset: offset + PAGE < total ? offset + PAGE : undefined };
  }

  async restoreHidden(user: RequestUser, key: string): Promise<void> {
    const sources = await this.hiddenSources(user);
    const release = RELEASE_KEY.exec(key);
    if (release && sources.releases) return this.newReleases.setState(user, Number(release[1]), null);
    const work = WORK_KEY.exec(key);
    if (work && sources.works) {
      await this.newReleases.showWork(user.id, work[1]);
      return this.discoverRepository.setDismissal(user.id, work[1], null);
    }
    throw new NotFoundException('Hidden book not found');
  }

  async clearHidden(user: RequestUser): Promise<void> {
    const sources = await this.hiddenSources(user);
    const releases = sources.releases && !sources.works ? await this.newReleases.dismissedReleases(user.id) : [];
    await this.repository.clearHidden(
      user.id,
      sources,
      releases.map(({ workHash }) => workHash),
    );
  }
}

function hiddenBook({ kind, ref, reason, hiddenAt, work, release }: HiddenRow): DiscoverHiddenBook | null {
  const listed = { key: `${kind}:${ref}`, reason, hiddenAt: hiddenAt.toISOString() };
  if (work) {
    const { workKey, title, authors, seriesName, seriesIndex, coverUrl, coverShape } = work;
    return { ...listed, workKey, title, authors, seriesName: seriesName ?? null, seriesIndex: seriesIndex ?? null, coverUrl, coverShape };
  }
  if (!release) return null;
  const { title, authors, seriesName, seriesIndex, coverUrl } = release;
  return {
    ...listed,
    workKey: discoveryWorkKey(title, authors[0] ?? ''),
    title,
    authors,
    seriesName,
    seriesIndex: seriesIndex === null ? null : String(seriesIndex),
    coverUrl,
    coverShape: releaseCoverShape(coverUrl),
  };
}
