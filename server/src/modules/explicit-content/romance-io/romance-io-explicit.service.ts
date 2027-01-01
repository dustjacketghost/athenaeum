import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  DEFAULT_ROMANCE_IO_EXPLICIT_LEVEL,
  ROMANCE_IO_EXPLICIT_LEVEL_KEY,
  ROMANCE_IO_EXPLICIT_LEVELS,
  ROMANCE_IO_PROVIDER_KEY,
  type RomanceIoBookResult,
  type RomanceIoExplicitLevel,
  type RomanceIoExplicitStatus,
} from '@bookorbit/types';

import { BookChangesService } from '../../../common/book-changes/book-changes.service';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import type { NewRomanceIoCheckRow } from '../../../db/schema';
import { AppSettingsService } from '../../app-settings/app-settings.service';
import { BookFolderFilesService } from '../../file-write/folder-files/book-folder-files.service';
import { HttpProviderClient, HttpProviderError, type HttpProviderTarget } from '../../metadata-http-provider/http-provider.client';
import { MetadataHttpProviderCatalog } from '../../metadata-http-provider/metadata-http-provider.catalog';
import { pickRecord, readRecord, searchTitle, type RomanceIoRecord } from './romance-io-match';
import { RomanceIoChecksRepository, type RomanceIoDueBook } from './romance-io-checks.repository';

const EVENT = 'explicit.romance_io';
const BATCH_SIZE = 25;
/** Left between books, so a person's own metadata search gets its turn at Romance.io. */
const PAUSE_BETWEEN_BOOKS_MS = 2_000;
/** Each result costs Romance.io one more page, and the book is almost always among the first. */
const RESULTS_PER_BOOK = 2;
const MIN_TIMEOUT_MS = 20_000;
/** After this many books in a row without an answer, wait before asking again. */
const FAILURES_BEFORE_WAIT = 5;
const WAIT_AFTER_FAILURES_MS = 6 * 60 * 60 * 1000;
const WAIT_AFTER_THROTTLE_MS = 60 * 60 * 1000;

type Look = Omit<NewRomanceIoCheckRow, 'bookId'>;

/**
 * Fork: reads each book's spice level from the Romance.io provider and marks books explicit from the
 * level the admin chose. It walks the library slowly in the background, only while the provider is
 * switched on, and only through books nothing else has decided on. The saved checks are the
 * progress, so a restart carries on where it stopped.
 */
@Injectable()
export class RomanceIoExplicitService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RomanceIoExplicitService.name);
  private pass: Promise<void> | null = null;
  private waitUntil = 0;
  private stopping = false;
  private lastFlagChange: Promise<unknown> = Promise.resolve();
  private unsubscribe: (() => void) | null = null;
  protected pauseMs = PAUSE_BETWEEN_BOOKS_MS;

  constructor(
    private readonly repository: RomanceIoChecksRepository,
    private readonly catalog: MetadataHttpProviderCatalog,
    private readonly client: HttpProviderClient,
    private readonly appSettings: AppSettingsService,
    private readonly folderFiles: BookFolderFilesService,
    private readonly bookChanges: BookChangesService,
  ) {}

  onApplicationBootstrap(): void {
    let wasActive = this.target() !== null;
    this.unsubscribe = this.catalog.onChange(() => {
      const active = this.target() !== null;
      if (active && !wasActive) {
        this.waitUntil = 0;
        this.start();
      }
      wasActive = active;
    });
    this.start();
  }

  onModuleDestroy(): void {
    this.stopping = true;
    this.unsubscribe?.();
  }

  async status(): Promise<RomanceIoExplicitStatus> {
    const [fromLevel, counts] = await Promise.all([this.fromLevel(), this.repository.counts()]);
    const active = this.target() !== null;
    return { fromLevel, active, waiting: active && Date.now() < this.waitUntil, ...counts };
  }

  /** What Edit Metadata shows for one book. A look that got no answer keeps an earlier level, without its date. */
  async resultFor(bookId: number): Promise<RomanceIoBookResult | null> {
    const check = await this.repository.find(bookId);
    if (!check) return this.target() ? { state: 'unchecked' } : null;
    const checkedAt = check.checkedAt.toISOString();
    if (check.level !== null) {
      return { state: 'level', level: check.level, label: check.label ?? '', checkedAt: check.outcome === 'failed' ? null : checkedAt };
    }
    return check.outcome === 'no_level' || check.outcome === 'no_match' ? { state: check.outcome, checkedAt } : { state: 'unchecked' };
  }

  /** Saves the level and applies it to every book already looked up. */
  async setLevel(fromLevel: RomanceIoExplicitLevel, userId: number): Promise<RomanceIoExplicitStatus> {
    const startedAt = Date.now();
    this.logger.log(`[${EVENT}_level] [start] userId=${userId} fromLevel=${fromLevel} - applying the spice level`);
    try {
      const { marked, cleared } = await this.oneAtATime(async () => {
        const before = await this.fromLevel();
        await this.appSettings.setValue(ROMANCE_IO_EXPLICIT_LEVEL_KEY, String(fromLevel));
        try {
          return await this.repository.applyLevel(levelOrNull(fromLevel));
        } catch (error) {
          await this.appSettings.setValue(ROMANCE_IO_EXPLICIT_LEVEL_KEY, String(before));
          throw error;
        }
      });
      this.announce([...marked, ...cleared]);
      this.logger.log(
        `[${EVENT}_level] [end] userId=${userId} fromLevel=${fromLevel} durationMs=${Date.now() - startedAt} marked=${marked.length} cleared=${cleared.length} - spice level applied`,
      );
    } catch (error) {
      this.logger.error(
        `[${EVENT}_level] [fail] userId=${userId} fromLevel=${fromLevel} durationMs=${Date.now() - startedAt} ${errorFields(error)} - spice level not applied`,
      );
      throw error;
    }
    this.start();
    return this.status();
  }

  @Cron('0 23 * * * *')
  runScheduled(): void {
    this.start();
  }

  /** Resolves once the pass under way, if any, has ended. For tests. */
  async whenIdle(): Promise<void> {
    await this.pass;
  }

  private start(): void {
    if (this.pass || this.stopping || Date.now() < this.waitUntil || !this.target()) return;
    this.pass = this.run()
      .catch((error: unknown) => this.logger.error(`[${EVENT}_pass] [fail] ${errorFields(error)} - the pass stopped`))
      .finally(() => {
        this.pass = null;
      });
  }

  private async run(): Promise<void> {
    const startedAt = Date.now();
    const totals = { looked: 0, marked: 0, failed: 0 };
    let failuresInARow = 0;
    let books = (await this.fromLevel()) === 0 ? [] : await this.repository.findDue(BATCH_SIZE);
    if (books.length === 0) return;
    this.logger.log(`[${EVENT}_pass] [start] - reading spice levels`);
    try {
      while (books.length > 0) {
        for (const book of books) {
          // Read for every book: the provider or the level may have been changed since the last one.
          const [target, fromLevel] = [this.target(), await this.fromLevel()];
          if (this.stopping || !target || fromLevel === 0) return;
          const look = await this.look(target, book);
          if (look === 'throttled') return;
          totals.looked += 1;
          if (await this.record(book.bookId, look)) totals.marked += 1;
          if (look.outcome === 'failed') {
            totals.failed += 1;
            failuresInARow += 1;
            if (failuresInARow >= FAILURES_BEFORE_WAIT) {
              this.waitUntil = Date.now() + WAIT_AFTER_FAILURES_MS;
              return;
            }
          } else {
            failuresInARow = 0;
          }
          await new Promise((resolve) => setTimeout(resolve, this.pauseMs));
        }
        books = await this.repository.findDue(BATCH_SIZE);
      }
    } finally {
      this.logger.log(
        `[${EVENT}_pass] [end] durationMs=${Date.now() - startedAt} looked=${totals.looked} marked=${totals.marked} failed=${totals.failed} waiting=${Date.now() < this.waitUntil} - spice level pass ended`,
      );
    }
  }

  private async record(bookId: number, look: Look): Promise<boolean> {
    // A flag the book's folder came with is taken over first, so Romance.io's cannot stand in for it.
    if (look.outcome === 'level') await this.folderFiles.adoptExplicit(bookId);
    const marked = await this.oneAtATime(async () => this.repository.record({ bookId, ...look }, levelOrNull(await this.fromLevel())));
    if (marked) this.announce([bookId]);
    return marked;
  }

  /** The level in force is read and applied in one turn, so a book cannot be marked by a level just replaced. */
  private oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const turn = this.lastFlagChange.then(change);
    this.lastFlagChange = turn.catch(() => undefined);
    return turn;
  }

  private async look(target: HttpProviderTarget, book: RomanceIoDueBook): Promise<Look | 'throttled'> {
    const startedAt = Date.now();
    try {
      const knownId = book.chosenId ?? book.foundId;
      if (knownId) {
        const known = readRecord(await this.client.lookup(target, knownId));
        if (known && (book.chosenId || pickRecord(book, [known]))) return found(known, false);
      }
      const query = new URLSearchParams({
        query: searchTitle(book.title),
        author: book.authors[0] ?? '',
        limit: String(RESULTS_PER_BOOK),
        mediaType: 'book',
      });
      const body = (await this.client.search(target, query)) as { matches?: unknown; partial?: unknown } | null;
      if (!Array.isArray(body?.matches)) throw new HttpProviderError('failed', 'search answer has no matches list');
      const records = body.matches.map(readRecord).filter((record): record is RomanceIoRecord => record !== null);
      const match = pickRecord(book, records);
      const partial = body.partial === true;
      if (match) return found(match, partial);
      return { outcome: partial ? 'failed' : 'no_match' };
    } catch (error) {
      this.logger.warn(
        `[${EVENT}_book] [fail] bookId=${book.bookId} durationMs=${Date.now() - startedAt} ${errorFields(error)} - spice level not read`,
      );
      if (error instanceof HttpProviderError && error.kind === 'throttled') {
        this.waitUntil = Date.now() + Math.max((error.retryAfterSeconds ?? 0) * 1000, WAIT_AFTER_THROTTLE_MS);
        return 'throttled';
      }
      return { outcome: 'failed' };
    }
  }

  private target(): HttpProviderTarget | null {
    const provider = this.catalog.active().find((entry) => entry.key === ROMANCE_IO_PROVIDER_KEY);
    return provider ? { ...provider.target, timeoutMs: Math.max(provider.target.timeoutMs, MIN_TIMEOUT_MS) } : null;
  }

  private async fromLevel(): Promise<RomanceIoExplicitLevel> {
    const raw = await this.appSettings.getValue(ROMANCE_IO_EXPLICIT_LEVEL_KEY);
    return ROMANCE_IO_EXPLICIT_LEVELS.find((level) => String(level) === raw) ?? DEFAULT_ROMANCE_IO_EXPLICIT_LEVEL;
  }

  private announce(bookIds: number[]): void {
    if (bookIds.length === 0) return;
    for (const bookId of bookIds) this.folderFiles.schedule(bookId);
    this.bookChanges.notify({ bookIds });
  }
}

function levelOrNull(level: RomanceIoExplicitLevel): number | null {
  return level === 0 ? null : level;
}

/** A search that was cut short leaves a record without its page, so a missing level means nothing. */
function found(record: RomanceIoRecord, partial: boolean): Look {
  if (record.spice) return { outcome: 'level', romanceIoId: record.id, level: record.spice.level, label: record.spice.label.slice(0, 100) };
  return partial ? { outcome: 'failed' } : { outcome: 'no_level', romanceIoId: record.id };
}

function errorFields(error: unknown): string {
  return `errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
}
