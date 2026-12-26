import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { BookDockSettings } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { ScannerService } from '../scanner/scanner.service';
import { BookDockDuplicateService } from './book-dock-duplicate.service';
import { BookDockFinalizeService, resolveAutoFinalizeMetadata } from './book-dock-finalize.service';
import { BookDockRepository, type BookDockMatchCheckRow } from './book-dock.repository';
import { LibraryDockRegistry } from './library-dock-registry.service';
import { resolveDockSettings, type LibraryDockSettingsSource } from './library-dock-settings';

const CHECK_BATCH_SIZE = 50;
/** Books arrive in bursts, so a check waits until they stop, or this long after the first at most. */
export const MATCH_CHECK_SETTLE_MS = 5_000;
export const MATCH_CHECK_MAX_WAIT_MS = 60_000;

/**
 * Fork. A docked file is compared with its library when it arrives or changes, so a book that
 * reaches the library afterwards leaves the file unmarked. Once new books settle, and once at
 * startup, every waiting file without a match is compared again. A file that now matches has its
 * hold worked out again; nothing is ever filed from here.
 */
@Injectable()
export class BookDockMissedMatchService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BookDockMissedMatchService.name);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstRequestAt: number | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly repo: BookDockRepository,
    private readonly duplicates: BookDockDuplicateService,
    private readonly finalize: BookDockFinalizeService,
    private readonly appSettings: AppSettingsService,
    private readonly dockRegistry: LibraryDockRegistry,
    private readonly scanner: ScannerService,
  ) {}

  onModuleInit(): void {
    this.scanner.onBooksAdded(() => this.requestCheck());
  }

  onApplicationBootstrap(): void {
    this.requestCheck();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }

  requestCheck(): void {
    if (this.stopped) return;
    const now = Date.now();
    this.firstRequestAt ??= now;
    const latest = this.firstRequestAt + MATCH_CHECK_MAX_WAIT_MS - now;
    this.schedule(Math.max(0, Math.min(MATCH_CHECK_SETTLE_MS, latest)));
  }

  private schedule(delayMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.runWhenIdle(), delayMs);
    this.timer.unref?.();
  }

  private runWhenIdle(): void {
    this.timer = null;
    if (this.stopped) return;
    // "Ready to file" leaves out held files, so a hold set part-way through a person's filing would
    // drop the file from the batch they chose. The check waits for the batch to end.
    if (this.running || this.finalize.isPersonFiling()) {
      this.schedule(MATCH_CHECK_SETTLE_MS);
      return;
    }
    this.firstRequestAt = null;
    this.running = this.check().finally(() => {
      this.running = null;
    });
  }

  private async check(): Promise<void> {
    const startedAt = Date.now();
    let checked = 0;
    let matched = 0;
    try {
      const global = await this.appSettings.getBookDockSettings();
      const docks = new Map((await this.dockRegistry.all()).map((dock) => [dock.id, dock]));
      let afterId = 0;
      while (!this.stopped) {
        if (this.finalize.isPersonFiling()) {
          this.requestCheck();
          break;
        }
        const rows = await this.repo.findFilesForMatchCheck(CHECK_BATCH_SIZE, afterId);
        if (rows.length === 0) break;
        const ids = await this.findNewMatches(rows, global, docks);
        if (ids.length > 0) this.finalize.reviewHolds(ids);
        checked += rows.length;
        matched += ids.length;
        afterId = rows[rows.length - 1]!.id;
      }
      if (matched > 0) {
        this.logger.log(
          `[book_dock.missed_match_check] [end] checked=${checked} matched=${matched} durationMs=${Date.now() - startedAt} - waiting files that match a library book queued for review`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `[book_dock.missed_match_check] [fail] checked=${checked} matched=${matched} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - waiting files could not be compared with the library`,
      );
    }
  }

  private async findNewMatches(
    rows: BookDockMatchCheckRow[],
    global: BookDockSettings,
    docks: ReadonlyMap<number, LibraryDockSettingsSource>,
  ): Promise<number[]> {
    const targets = new Map<number, number>();
    const inputs = rows.flatMap((row) => {
      const settings = resolveDockSettings(row.dockId === null ? null : (docks.get(row.dockId) ?? null), global);
      const fallback = row.dockId === null && settings.autoFinalizeEnabled ? global.autoFinalizeLibraryId : null;
      const libraryId = row.targetLibraryId ?? fallback;
      if (libraryId === null) return [];
      targets.set(row.id, libraryId);
      const metadata = resolveAutoFinalizeMetadata(
        settings.autoFinalizeMetadataMode,
        row.embeddedMetadata,
        row.fetchedMetadata,
        row.selectedMetadata,
      );
      return [{ fileId: row.id, metadata, formats: [] }];
    });
    const matches = await this.duplicates.findMatches(inputs, [...new Set(targets.values())]);
    return [...matches].filter(([fileId, found]) => found.some((match) => match.libraryId === targets.get(fileId))).map(([fileId]) => fileId);
  }
}
