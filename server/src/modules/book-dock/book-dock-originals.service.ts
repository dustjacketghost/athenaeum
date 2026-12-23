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
   * Called before filing moves anything, because some formats take their title from the file name
   * when they carry none, and by then that name is the library's. `files` has the main file first.
   * `leftBehind` are the unit's files the library does not take. Never throws: the book is filed
   * whether or not this can be saved.
   */
  async capture(row: BookDockFileRow, files: readonly FiledFile[], leftBehind: readonly string[]): Promise<OriginalFile[]> {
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
      return entries;
    } catch (err) {
      this.logFailure(row.id, files.length, startedAt, err);
      return [];
    }
  }

  /** Called once the files have their library rows. Never throws, for the same reason. */
  async save(rowId: number, originals: OriginalFile[]): Promise<void> {
    const startedAt = Date.now();
    try {
      await this.originals.record(originals);
    } catch (err) {
      this.logFailure(rowId, originals.length, startedAt, err);
    }
  }

  /**
   * The dock read one file only, which is not the main one when the library prefers another format,
   * and laid an Audiobookshelf folder's metadata.json over what it read. Anything else is read here.
   */
  private async detailsOf(
    row: BookDockFileRow,
    file: FiledFile,
    isMain: boolean,
    fromAudiobookshelf: boolean,
  ): Promise<Pick<OriginalFile, 'fileMetadata' | 'absMetadata'>> {
    if (file.sourcePath === row.absolutePath && !fromAudiobookshelf) return { fileMetadata: row.embeddedMetadata, absMetadata: null };
    const fileMetadata = file.format ? await this.metadata.readFileDetails(file.sourcePath, file.format) : null;
    if (!isMain || !fromAudiobookshelf || isDeepStrictEqual(fileMetadata, row.embeddedMetadata)) return { fileMetadata, absMetadata: null };
    return { fileMetadata, absMetadata: row.embeddedMetadata };
  }

  private logFailure(rowId: number, files: number, startedAt: number, err: unknown): void {
    const error = err instanceof Error ? err : new Error(String(err));
    this.logger.warn(
      `[book_dock.save_originals] [fail] fileId=${rowId} files=${files} durationMs=${Date.now() - startedAt} errorClass=${error.name} error="${sanitizeLogValue(error.message)}" - original file info could not be saved`,
    );
  }
}

const NO_DETAILS: { fileMetadata: BookDockMetadata | null; absMetadata: BookDockMetadata | null } = { fileMetadata: null, absMetadata: null };

function folderInDock(root: string, path: string): string | null {
  const info = classifyDockPath(root, path);
  if (info.area !== 'unsorted' && info.area !== 'dock') return null;
  return info.relParts.slice(0, -1).join('/') || null;
}
