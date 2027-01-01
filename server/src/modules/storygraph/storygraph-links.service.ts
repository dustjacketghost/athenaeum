import { ConflictException, Injectable } from '@nestjs/common';
import { STORYGRAPH_LINKS_PAGE_SIZE, type StorygraphLinksPage } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { LibraryService } from '../library/library.service';
import type { ListStorygraphLinksDto } from './dto';
import { StorygraphLinksRepository } from './storygraph-links.repository';
import { StorygraphPendingLinksService } from './storygraph-pending-links.service';

/** Fork: the StoryGraph links list, split into the books that need a look and the ones that are settled. */
@Injectable()
export class StorygraphLinksService {
  constructor(
    private readonly repository: StorygraphLinksRepository,
    private readonly pendingLinks: StorygraphPendingLinksService,
    private readonly libraryService: LibraryService,
  ) {}

  async list(user: RequestUser, query: ListStorygraphLinksDto): Promise<StorygraphLinksPage> {
    const scope = {
      accessibleLibraryIds: await this.libraryService.findAccessibleLibraryIds(user),
      contentFilters: user.isSuperuser ? undefined : user.contentFilters,
    };
    const search = query.q?.trim() || undefined;
    const pageSize = STORYGRAPH_LINKS_PAGE_SIZE;
    const counts = await this.repository.count(user.id, scope, search);
    const page = Math.min(query.page ?? 1, Math.max(1, Math.ceil(counts[query.view] / pageSize)));
    const rows = await this.repository.find(user.id, scope, query.view, search, pageSize, (page - 1) * pageSize);
    const pending = await this.pendingLinks.forBooks(
      user.id,
      rows.map((row) => row.bookId),
    );
    return { items: rows.map((row) => ({ ...row, pendingLink: pending.get(row.bookId) ?? null })), page, pageSize, counts };
  }

  async confirm(userId: number, bookId: number, storygraphBookId: string): Promise<void> {
    if (!(await this.repository.confirm(userId, bookId, storygraphBookId))) throw new ConflictException('This link has changed');
  }
}
