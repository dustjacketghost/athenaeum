import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  ROMANCE_IO_LINKS_PAGE_SIZE,
  ROMANCE_IO_PROVIDER_KEY,
  type IgnoreRomanceIoBooksResult,
  type RomanceIoBookResult,
  type RomanceIoCandidate,
  type RomanceIoLinksPage,
} from '@bookorbit/types';

import type { RequestUser } from '../../../common/types/request-user';
import { BookService } from '../../book/book.service';
import { LibraryService } from '../../library/library.service';
import type { IgnoreRomanceIoBooksDto, ListRomanceIoLinksDto, SearchRomanceIoDto } from '../dto/romance-io-links.dto';
import { RomanceIoExplicitService, resultOf } from './romance-io-explicit.service';
import { RomanceIoLinksRepository, type RomanceIoLinksScope } from './romance-io-links.repository';

const ID = /^[0-9a-f]{24}$/i;

/** The id in what someone pasted: the id itself, or the address of a book's page on Romance.io. */
export function romanceIoIdFrom(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text.toLowerCase();
  const address = /^(?:https?:\/\/)?(?:www\.)?romance\.io\/books\/([0-9a-f]{24})(?:[/?#]|$)/i.exec(text);
  return address ? address[1].toLowerCase() : null;
}

/** Fork: going through the books Romance.io had no match for, to link them by hand or set them aside. */
@Injectable()
export class RomanceIoLinksService {
  private readonly logger = new Logger(RomanceIoLinksService.name);

  constructor(
    private readonly repository: RomanceIoLinksRepository,
    private readonly romanceIo: RomanceIoExplicitService,
    private readonly books: BookService,
    private readonly libraries: LibraryService,
  ) {}

  async list(query: ListRomanceIoLinksDto, user: RequestUser): Promise<RomanceIoLinksPage> {
    const scope = await this.scope(user);
    const pageSize = ROMANCE_IO_LINKS_PAGE_SIZE;
    const counts = await this.repository.count(scope, query);
    const page = Math.min(query.page ?? 1, Math.max(1, Math.ceil(counts[query.view] / pageSize)));
    const rows = await this.repository.find(scope, query.view, query, pageSize, (page - 1) * pageSize);
    return {
      items: rows.map(({ check, ...row }) => ({
        ...row,
        url: check.romanceIoId ? this.romanceIo.urlOf(check.romanceIoId) : null,
        result: resultOf(check),
      })),
      page,
      pageSize,
      counts,
      active: this.romanceIo.active,
    };
  }

  async search(query: SearchRomanceIoDto): Promise<RomanceIoCandidate[]> {
    const records = await this.romanceIo.search(query.title, query.author ?? '');
    return records.map(({ id, title, authors, spice }) => ({ id, title, authors, level: spice?.level ?? null, url: this.romanceIo.urlOf(id) }));
  }

  /** Reads the book's page first, so an address that leads nowhere is never saved. */
  async link(bookId: number, pasted: string, user: RequestUser): Promise<RomanceIoBookResult> {
    const id = romanceIoIdFrom(pasted);
    if (!id) throw new BadRequestException('That is not a Romance.io book');
    await this.books.verifyBookAccess(bookId, user, 'editor');
    const record = await this.romanceIo.read(id);
    await this.books.updateMetadata(bookId, { externalProviderIds: { [ROMANCE_IO_PROVIDER_KEY]: record.id } }, user);
    const result = await this.romanceIo.saveChosen(bookId, record);
    this.logger.log(`[explicit.romance_io_link] [end] bookId=${bookId} userId=${user.id} state=${result.state} - book linked by hand`);
    return result;
  }

  async setIgnored(dto: IgnoreRomanceIoBooksDto, user: RequestUser): Promise<IgnoreRomanceIoBooksResult> {
    const startedAt = Date.now();
    const scope = { ...(await this.scope(user)), libraryIds: await this.libraries.findEditableLibraryIds(user) };
    const changed = await this.repository.setIgnored(scope, dto.ignored, dto.bookIds ? { bookIds: dto.bookIds } : { filter: dto.filter ?? {} });
    this.logger.log(
      `[explicit.romance_io_ignore] [end] userId=${user.id} ignored=${dto.ignored} durationMs=${Date.now() - startedAt} changed=${changed} - books set aside or brought back`,
    );
    return { changed };
  }

  private async scope(user: RequestUser): Promise<RomanceIoLinksScope> {
    return {
      libraryIds: await this.libraries.findAccessibleLibraryIds(user),
      contentFilters: user.isSuperuser ? undefined : user.contentFilters,
    };
  }
}
