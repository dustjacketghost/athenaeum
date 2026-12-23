import { Injectable } from '@nestjs/common';
import { extname } from 'path';
import type { BookDockMetadata, BookOriginal, BookOriginalDetails, BookOriginalsResponse } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { BookFileOriginalRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { BookOriginalsRepository } from './book-originals.repository';

export interface OriginalFile {
  /** Where filing put it. */
  filedPath: string;
  fileName: string;
  folder: string | null;
  format: string | null;
  fileMetadata: BookDockMetadata | null;
  absMetadata: BookDockMetadata | null;
}

/** Fork. The name, folder and details each file had before the Book Dock filed it. */
@Injectable()
export class BookOriginalsService {
  constructor(
    private readonly repository: BookOriginalsRepository,
    private readonly bookService: BookService,
  ) {}

  async record(files: OriginalFile[]): Promise<number> {
    const fileIds = await this.repository.findFileIdsByPath(files.map((file) => file.filedPath));
    const perFormat = new Map<string | null, number>();
    for (const file of files) perFormat.set(file.format, (perFormat.get(file.format) ?? 0) + 1);

    const seen = new Set<string | null>();
    const rows = files.flatMap((file) => {
      const bookFileId = fileIds.get(file.filedPath);
      const first = !seen.has(file.format);
      seen.add(file.format);
      if (bookFileId === undefined) return [];
      return [
        {
          bookFileId,
          fileName: file.fileName,
          folder: file.folder,
          format: file.format,
          searchName: first ? searchNameOf(file, perFormat.get(file.format) ?? 1) : null,
          fileMetadata: withoutBulk(file.fileMetadata),
          absMetadata: withoutBulk(file.absMetadata),
        },
      ];
    });
    await this.repository.insert(rows);
    return rows.length;
  }

  async list(bookId: number, user: RequestUser): Promise<BookOriginalsResponse> {
    await this.bookService.verifyBookAccess(bookId, user);
    const groups = new Map<string, BookFileOriginalRow[]>();
    for (const row of await this.repository.findByBookId(bookId)) {
      const key = `${row.filedAt.getTime()}:${row.format ?? ''}`;
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    return { items: [...groups.values()].map(toOriginal) };
  }
}

function toOriginal(rows: BookFileOriginalRow[]): BookOriginal {
  const first = rows[0]!;
  const details: BookOriginalDetails[] = [];
  const absMetadata = rows.find((row) => row.absMetadata)?.absMetadata;
  const fileMetadata = rows.find((row) => row.fileMetadata)?.fileMetadata;
  if (absMetadata) details.push({ source: 'audiobookshelf', metadata: absMetadata });
  if (fileMetadata) details.push({ source: 'file', metadata: fileMetadata });
  return {
    fileId: first.bookFileId,
    format: first.format,
    fileName: first.fileName,
    fileCount: rows.length,
    folder: sharedFolder(rows.map((row) => row.folder)),
    filedAt: first.filedAt.toISOString(),
    details,
  };
}

/** The folder all the files were in, so an audiobook split into `CD 1` and `CD 2` shows the book's own. */
function sharedFolder(folders: (string | null)[]): string | null {
  const [first, ...others] = folders.map((folder) => folder?.split('/') ?? []);
  let shared = first ?? [];
  for (const parts of others) {
    const differs = shared.findIndex((part, index) => parts[index] !== part);
    if (differs !== -1) shared = shared.slice(0, differs);
  }
  return shared.length > 0 ? shared.join('/') : null;
}

function searchNameOf(file: OriginalFile, filesOfFormat: number): string | null {
  if (filesOfFormat === 1) return file.fileName.slice(0, file.fileName.length - extname(file.fileName).length) || null;
  return file.folder?.split('/').at(-1)?.slice(0, 500) ?? null;
}

/** Chapters can run to hundreds of rows and putting details back never uses them, or a looked-up cover. */
function withoutBulk(metadata: BookDockMetadata | null): BookDockMetadata | null {
  if (!metadata) return null;
  const kept = { ...metadata };
  delete kept.chapters;
  delete kept.coverUrl;
  delete kept.otherFormatCoverUrl;
  return Object.keys(kept).length > 0 ? kept : null;
}
