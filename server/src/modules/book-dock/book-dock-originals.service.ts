import { Injectable, Logger } from '@nestjs/common';
import { basename } from 'path';
import { isDeepStrictEqual } from 'util';
import type { BookDockMetadata } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { BookDockFileRow } from '../../db/schema';
import { BookOriginalsService, type OriginalFile } from '../book-originals/book-originals.service';
import { isAbsMetadataFile } from './abs-metadata-import';
import { BookDockMetadataService } from './book-dock-metadata.service';
import { BookDockPathsService } from './book-dock-paths.service';
import { classifyDockPath } from './library-dock-paths';

export interface FiledFile {
  sourcePath: string;
  destPath: string;
  format: string | null;
  role: string;
}

/** Fork. Saves what a unit's files were called and said before filing renames them and its row goes. */
@Injectable()
export class BookDockOriginalsService {
  private readonly logger = new Logger(BookDockOriginalsService.name);

  constructor(
    private readonly originals: BookOriginalsService,
    private readonly metadata: BookDockMetadataService,
    private readonly paths: BookDockPathsService,
  ) {}

  /**
   * `files` has the main file first, already at its place in the library and not yet written to.
   * `leftBehind` are the unit's files the library did not take. Never throws: the book is filed
   * whether or not this could be saved.
   */
  async record(row: BookDockFileRow, files: FiledFile[], leftBehind: readonly string[]): Promise<void> {
    const startedAt = Date.now();
    try {
      const content = files.filter((file) => file.role === 'content');
      const fromAudiobookshelf = [...files.map((file) => file.sourcePath), ...leftBehind].some(isAbsMetadataFile);
      const root = await this.paths.root();
      const seen = new Set<string | null>();
      const entries: OriginalFile[] = [];
      for (const [index, file] of content.entries()) {
        const firstOfFormat = !seen.has(file.format);
        seen.add(file.format);
        const details = firstOfFormat ? await this.detailsOf(row, file, index === 0, fromAudiobookshelf) : NO_DETAILS;
        entries.push({
          filedPath: file.destPath,
          fileName: basename(file.sourcePath),
          folder: folderInDock(root, file.sourcePath),
          format: file.format,
          ...details,
        });
      }
      await this.originals.record(entries);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.logger.warn(
        `[book_dock.save_originals] [fail] fileId=${row.id} files=${files.length} durationMs=${Date.now() - startedAt} errorClass=${error.name} error="${sanitizeLogValue(error.message)}" - original file info could not be saved`,
      );
    }
  }

  /**
   * The dock read the main file only, and an Audiobookshelf folder's metadata.json was laid over what
   * it read. So another format, and the main file of such a folder, are read for themselves here.
   */
  private async detailsOf(
    row: BookDockFileRow,
    file: FiledFile,
    isMain: boolean,
    fromAudiobookshelf: boolean,
  ): Promise<Pick<OriginalFile, 'fileMetadata' | 'absMetadata'>> {
    if (isMain && !fromAudiobookshelf) return { fileMetadata: row.embeddedMetadata, absMetadata: null };
    const fileMetadata = file.format ? await this.metadata.readFileDetails(file.destPath, file.format) : null;
    if (!isMain || isDeepStrictEqual(fileMetadata, row.embeddedMetadata)) return { fileMetadata, absMetadata: null };
    return { fileMetadata, absMetadata: row.embeddedMetadata };
  }
}

const NO_DETAILS: { fileMetadata: BookDockMetadata | null; absMetadata: BookDockMetadata | null } = { fileMetadata: null, absMetadata: null };

function folderInDock(root: string, path: string): string | null {
  const info = classifyDockPath(root, path);
  if (info.area !== 'unsorted' && info.area !== 'dock') return null;
  return info.relParts.slice(0, -1).join('/') || null;
}
