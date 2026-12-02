import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { realpath } from 'fs/promises';
import { dirname, join, sep } from 'path';

import { removeEmptyDirs } from '../../common/utils/file-move.utils';
import { removeEmptiedUnitDirectories } from './library-dock-fs';
import { classifyDockPath } from './library-dock-paths';

/** Where the Book Dock lives on disk, and tidying the folders a unit leaves behind in it. */
@Injectable()
export class BookDockPathsService {
  private rootPromise: Promise<string> | null = null;

  constructor(private readonly config: ConfigService) {}

  /** The real path, since the dock's stored paths are real paths and the setting may be a link. */
  root(): Promise<string> {
    if (!this.rootPromise) {
      const appDataPath = this.config.get<string>('storage.appDataPath') ?? '/data';
      const configured = this.config.get<string>('storage.bookDockPath') ?? join(appDataPath, 'book-dock');
      this.rootPromise = realpath(configured).catch(() => configured);
    }
    return this.rootPromise;
  }

  /**
   * Removes the folder a unit came from, and any parent folders that leaves empty, up to the dock
   * it sat in: the root for Unsorted, or a library's own `_libraries/<folder>`, which outlives its
   * files. `_libraries` itself and the reserved folders are never touched. A folder holding anything
   * besides system leftovers is kept for a person to look at.
   */
  async removeLeftoverFolders(directory: string): Promise<void> {
    const info = classifyDockPath(await this.root(), directory);
    if (info.area !== 'unsorted' && info.area !== 'dock') return;
    await removeEmptyDirs(directory, info.dockRoot);
  }
}

/**
 * Tidies after a unit leaves the dock. First the folders inside the unit that its files came out of
 * (a two-disc audiobook's `CD 1` and `CD 2`), deepest first and never above the unit's own folder,
 * then the unit's own folder (for a single file, the folder it sat in) and any parents that leaves
 * empty. System leftovers do not keep a folder. Without the paths service only plainly empty folders
 * inside the unit and the unit's own folder are tried.
 */
export async function removeLeftoverFolders(
  paths: BookDockPathsService | undefined,
  row: { unitDirectory: string | null; absolutePath: string },
  filePaths: readonly string[] = [],
): Promise<void> {
  if (!paths) {
    if (row.unitDirectory) await removeEmptiedUnitDirectories(row.unitDirectory, [...filePaths]);
    return;
  }
  if (row.unitDirectory) {
    for (const directory of unitSubfolders(row.unitDirectory, filePaths)) await removeEmptyDirs(directory, row.unitDirectory);
  }
  await paths.removeLeftoverFolders(row.unitDirectory ?? dirname(row.absolutePath));
}

/** The folders between a unit's folder and its files, deepest first. */
function unitSubfolders(unitDirectory: string, filePaths: readonly string[]): string[] {
  const directories = new Set<string>();
  for (const path of filePaths) {
    for (let directory = dirname(path); directory.startsWith(unitDirectory + sep); directory = dirname(directory)) directories.add(directory);
  }
  // A folder's path is always longer than its parent's.
  return [...directories].sort((a, b) => b.length - a.length);
}
