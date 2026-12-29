import { Injectable, Logger } from '@nestjs/common';
import type { StorygraphPendingLink } from '@bookorbit/types';

import type { StorygraphPendingLinkRow } from '../../db/schema';
import { StorygraphAccessService } from './storygraph-access.service';
import { storygraphIdFromInput, type StorygraphSearchFailure } from './storygraph-book-match.service';
import { StorygraphRetryRepository } from './storygraph-retry.repository';

/** Every StoryGraph book id. Nothing else is kept: a typo could never go through later either. */
const STORYGRAPH_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Fork: links StoryGraph gave no answer about, kept until it does. */
@Injectable()
export class StorygraphPendingLinksService {
  private readonly logger = new Logger(StorygraphPendingLinksService.name);

  constructor(
    private readonly repository: StorygraphRetryRepository,
    private readonly access: StorygraphAccessService,
  ) {}

  /** False when what was pasted cannot be a StoryGraph book, so there is nothing to try again. */
  async save(userId: number, bookId: number, input: string, failure: StorygraphSearchFailure): Promise<boolean> {
    if (failure === 'session_expired') await this.access.noteSignedOut(userId);
    const storygraphBookId = storygraphIdFromInput(input);
    if (!STORYGRAPH_ID.test(storygraphBookId)) return false;
    await this.repository.savePendingLink(userId, bookId, storygraphBookId);
    this.logger.log(
      `[storygraph.pending_link] [end] userId=${userId} bookId=${bookId} durationMs=0 storygraphBookId=${storygraphBookId} reason=${failure} - link kept to try again`,
    );
    return true;
  }

  async forBook(userId: number, bookId: number): Promise<StorygraphPendingLink | null> {
    return (await this.forBooks(userId, [bookId])).get(bookId) ?? null;
  }

  async forBooks(userId: number, bookIds: number[]): Promise<Map<number, StorygraphPendingLink>> {
    const rows = await this.repository.findPendingLinks(userId, bookIds);
    return new Map(rows.map((row) => [row.bookId, toPendingLink(row)]));
  }

  countWaiting(userId: number): Promise<number> {
    return this.repository.countWaitingLinks(userId);
  }

  discard(userId: number, bookId: number): Promise<void> {
    return this.repository.deletePendingLink(userId, bookId);
  }
}

function toPendingLink(row: StorygraphPendingLinkRow): StorygraphPendingLink {
  return { storygraphBookId: row.storygraphBookId, status: row.status, savedAt: row.savedAt.toISOString() };
}
