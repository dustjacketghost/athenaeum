import { Injectable, Logger } from '@nestjs/common';
import { ChannelOnlyEvent, NotificationType, Permission, type ChannelFacts } from '@bookorbit/types';
import type { StoredBookRequestMediaKind } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { LibraryService } from '../library/library.service';
import type { RequestUser } from '../../common/types/request-user';
import { NewBooksAnnouncer } from '../notification/channels/new-books-announcer.service';
import { NotificationService, type NotifyPayload } from '../notification/notification.service';
import { ContentFilterRepository } from '../user/content-filter.repository';
import { BookRequestRepository, type AnnouncedBookRequest } from './book-request.repository';

export interface RequestNotification {
  title: string;
  message: string;
  actionUrl?: string;
  /** Whose own doing this is, when somebody did it just now. */
  causedByUserId?: number;
  meta: { requestId: number } & Record<string, unknown>;
}

/** Opens one request, over the list it sits in for whoever is being told about it. */
export function requestLink(requestId: number, selfServe: boolean): string {
  return `/requests/${requestId}?tab=${selfServe ? 'mine' : 'all'}`;
}

/**
 * One place for the two audiences this feature notifies, so the grab pipeline and the approval
 * flow cannot drift on who hears about what. A failed notification never fails the operation that
 * triggered it: a book that landed has landed whether or not the mail went out.
 *
 * One thing that happened is one `notify()` call, however many people hear of it: a notification
 * channel shared by all of them would otherwise repeat itself.
 */
@Injectable()
export class BookRequestNotifier {
  private readonly logger = new Logger(BookRequestNotifier.name);

  constructor(
    private readonly notifications: NotificationService,
    private readonly repo: BookRequestRepository,
    private readonly libraries: LibraryService,
    private readonly contentFilters: ContentFilterRepository,
    private readonly newBooks: NewBooksAnnouncer,
  ) {}

  /**
   * Fork. A new request, announced to approvers. One that is approved on the way in still reaches
   * the bell, so an instance with auto-approval on is not silent about who asked for what. Whoever
   * asked is left out, since they know what they asked.
   */
  async announceNewRequest(input: {
    requester: RequestUser;
    bookTitle: string;
    mediaKinds: StoredBookRequestMediaKind[];
    approved: boolean;
    requestId: number;
    /** The halves of a pair that still wait on somebody, which is all a channel is told of as waiting. */
    waitingKinds?: StoredBookRequestMediaKind[];
  }): Promise<void> {
    const { requester, bookTitle, mediaKinds, approved, requestId, waitingKinds = mediaKinds } = input;
    const both = mediaKinds.length > 1 ? ' as an ebook and an audiobook' : '';
    const askers = await this.askersWhoManageRequests(requestId);
    const meta = { requestId, bookTitle, requesterName: requester.name, bothFormats: mediaKinds.length > 1, approved };
    await this.dispatch(
      NotificationType.BookRequestSubmitted,
      {
        title: approved ? 'New book request (approved automatically)' : 'New book request',
        message: `${requester.name} requested "${bookTitle}"${both}`,
        actionUrl: requestLink(requestId, false),
        causedByUserId: requester.id,
        meta,
        scope: { kind: 'permission', permission: Permission.ManageBookRequests, excludeUserIds: [...new Set([requester.id, ...askers])] },
        // A channel says this one waits for approval; one that does not is told by announceAutoApproved.
        ...(approved ? { channels: 'none' as const } : {}),
      },
      null,
      { ...meta, bothFormats: waitingKinds.length > 1 },
    );
  }

  /**
   * Everyone who can act on the queue, resolved by permission rather than by enumerating users.
   * An approver who asked for this request themselves is left out: it is their own work.
   */
  async notifyApprovers(requestId: number, type: NotificationType, payload: RequestNotification): Promise<void> {
    const excludeUserIds = await this.askersWhoManageRequests(requestId);
    await this.dispatch(type, { ...payload, scope: { kind: 'permission', permission: Permission.ManageBookRequests, excludeUserIds } });
  }

  /**
   * A request nobody has to decide on. Whoever manages requests can hear of it in a channel, and the
   * bell stays quiet: nothing about it waits for anybody.
   */
  async announceAutoApproved(requestId: number, { requesterId, bothFormats }: { requesterId: number; bothFormats: boolean }): Promise<void> {
    const event = ChannelOnlyEvent.BookRequestAutoApproved;
    const announced = await this.repo.findAnnounced(requestId).catch(this.warn(event, 'request details not read'));
    this.notifications.tellChannels(event, {
      scope: { kind: 'permission', permission: Permission.ManageBookRequests },
      actionUrl: requestLink(requestId, false),
      causedByUserId: requesterId,
      ...(await this.adminRequestMark(requestId)),
      ...(announced ? { facts: requestFacts(announced, { requestId, bothFormats }, null) } : {}),
    });
  }

  /**
   * Who hears about one request going wrong.
   *
   * A self-serve row is nobody's queue item. Its owner picked the release, is the only person who
   * can act on what happened to it, and was deliberately kept out of the moderation queue on the
   * way in; telling every approver about it would be noise about work that is not theirs.
   */
  async notifyResponsible(request: { id: number; selfServe: boolean }, type: NotificationType, payload: RequestNotification): Promise<void> {
    if (request.selfServe) return this.notifyInterested(request.id, type, payload);
    return this.notifyApprovers(request.id, type, payload);
  }

  /** The requester plus every subscriber: everyone who put their name against this book. */
  async notifyInterested(requestId: number, type: NotificationType, payload: RequestNotification): Promise<void> {
    const userIds = await this.findAudience(requestId);
    if (!userIds) return;
    await this.dispatch(type, { ...payload, sharedActionUrl: requestLink(requestId, false), scope: { kind: 'users', userIds } });
  }

  /**
   * The same audience, told that their book landed, with the link resolved for each of them.
   *
   * Where a request files is deliberately allowed to be a library the requester cannot read: the
   * operator chose the instance default for the whole instance, and somebody who cannot see it is
   * exactly who it exists for. Saying so with a link that answers 403 is not deliberate. Anybody
   * who can open the book is sent to the book; everybody else is sent to their request list,
   * which is theirs whatever the destination turned out to be.
   *
   * Library access is only the first gate. Content restrictions hide individual books inside a
   * library somebody can otherwise open, so a restricted reader was still being handed a link to
   * a book their own queries refuse to return. Somebody exempted from their restrictions for
   * their own requests can open this one by definition, since this is one. The remaining case,
   * a restricted reader whose rules happen to admit this book anyway, is sent to the request list
   * rather than resolved exactly: one extra click beats a link that answers nothing.
   */
  async notifyBookAvailable(requestId: number, bookId: number | null, payload: Omit<RequestNotification, 'actionUrl'>): Promise<void> {
    const userIds = await this.findAudience(requestId);
    if (!userIds) return;
    if (bookId !== null) this.newBooks.requestArrived(bookId, userIds);
    const libraryId = bookId === null ? null : await this.repo.findBookLibraryId(bookId);
    const reachers = libraryId === null ? new Set<number>() : await this.libraries.findUserIdsWithAccess(libraryId, userIds);

    const restricted = await this.contentFilters.hasAnyContentFilters([...reachers]);
    const exempt = restricted.size > 0 ? await this.contentFilters.findExemptUserIds([...restricted]) : new Set<number>();

    const canOpen = (userId: number) => reachers.has(userId) && (!restricted.has(userId) || exempt.has(userId));
    const bookLink = bookId === null ? null : `/book/${bookId}`;
    await this.dispatch(
      NotificationType.BookRequestAvailable,
      {
        ...payload,
        actionUrl: '/requests',
        ...(bookLink === null ? {} : { actionUrlFor: new Map(userIds.filter(canOpen).map((userId) => [userId, bookLink])) }),
        sharedActionUrl: bookLink ?? requestLink(requestId, false),
        scope: { kind: 'users', userIds },
      },
      bookId,
    );
  }

  /**
   * Fork. Everyone with their name against a request, less an admin who asked for it: they are
   * the one fulfilling it, so a notice about their own request only repeats what they just did.
   * Nobody left is still an announcement, since a shared channel speaks to the whole household.
   * Null when the request has nobody's name on it at all.
   */
  private async findAudience(requestId: number): Promise<number[] | null> {
    const userIds = await this.repo.findInterestedUserIds(requestId);
    if (userIds.length === 0) return null;
    const askers = new Set(await this.askersWhoManageRequests(requestId));
    return userIds.filter((userId) => !askers.has(userId));
  }

  /** Fork. Set when nobody but an admin asked for this book, since a channel can leave such requests out. */
  private async adminRequestMark(requestId: number): Promise<{ adminRequest?: true }> {
    const askers = new Set(await this.askersWhoManageRequests(requestId));
    if (askers.size === 0) return {};
    const interested = await this.repo.findInterestedUserIds(requestId).catch(() => []);
    return interested.length > 0 && interested.every((userId) => askers.has(userId)) ? { adminRequest: true } : {};
  }

  /** Best effort, like the dispatch it serves: a failed lookup sends the notice rather than losing it. */
  private async askersWhoManageRequests(requestId: number): Promise<number[]> {
    try {
      return await this.repo.findAskersWhoManageRequests(requestId);
    } catch (err: unknown) {
      const errorClass = err instanceof Error ? err.name : 'Error';
      const message = sanitizeLogValue(err instanceof Error ? err.message : String(err));
      this.logger.warn(
        `[book_request.notify] [fail] requestId=${requestId} errorClass=${errorClass} error="${message}" - own-request lookup failed, notifying everyone`,
      );
      return [];
    }
  }

  private async dispatch(
    type: NotificationType,
    payload: Omit<NotifyPayload, 'type'> & RequestNotification,
    bookId: number | null = null,
    factsMeta: RequestNotification['meta'] = payload.meta,
  ): Promise<void> {
    // Facts only make a channel's message better, so the announcement goes out without them too.
    const announced = await this.repo.findAnnounced(payload.meta.requestId).catch(this.warn(type, 'request details not read'));
    await this.notifications
      .notify({
        type,
        ...payload,
        ...(await this.adminRequestMark(payload.meta.requestId)),
        ...(announced ? { facts: requestFacts(announced, factsMeta, bookId) } : {}),
      })
      .catch(this.warn(type, 'notification dispatch failed'));
  }

  private warn(type: string, outcome: string): (err: unknown) => void {
    return (err) => {
      const message = sanitizeLogValue(err instanceof Error ? err.message : String(err));
      this.logger.warn(`[book_request.notify] [fail] type=${type} error="${message}" - ${outcome}`);
    };
  }
}

function requestFacts(request: AnnouncedBookRequest, meta: RequestNotification['meta'], bookId: number | null): ChannelFacts {
  const reason = meta.reviewCode ?? meta.code ?? (meta.discarded ? 'discarded' : undefined);
  return {
    request: { id: request.id, status: request.status, formats: meta.bothFormats ? ['ebook', 'audiobook'] : [request.mediaKind] },
    book: { title: request.title, author: request.authors.join(', ') || null },
    requestedBy: request.requesterName,
    ...(typeof meta.note === 'string' ? { note: meta.note } : {}),
    ...(typeof reason === 'string' ? { reason } : {}),
    cover: { ...(bookId === null ? {} : { bookId }), ...(request.coverUrl ? { url: request.coverUrl } : {}) },
  };
}
