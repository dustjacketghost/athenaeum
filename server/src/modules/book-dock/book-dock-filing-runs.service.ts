import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';

import type { BookDockFilingProgress, BookDockFilingRunState, BookDockFinalizeResult } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { BookDockGateway } from './book-dock.gateway';

/** How long a finished filing's result can still be read by a page whose request was cut off. */
const FINISHED_RUN_KEPT_MS = 10 * 60_000;

/** One filing a person started, as the filing loop reports into it. */
export class BookDockFilingRun {
  total = 0;
  stopRequested = false;
  private done = 0;
  private failed = 0;
  private currentTitle: string | null = null;
  private finished = false;

  constructor(
    readonly runId: string,
    private readonly onChange: (progress: BookDockFilingProgress) => void,
  ) {}

  get isFinished(): boolean {
    return this.finished;
  }

  begin(total: number): void {
    this.total = total;
    this.changed();
  }

  fileStarted(title: string): void {
    this.currentTitle = title;
    this.changed();
  }

  fileFinished(success: boolean): void {
    this.done++;
    if (!success) this.failed++;
    // Files can join a merged group after the count was taken.
    this.total = Math.max(this.total, this.done);
    this.changed();
  }

  requestStop(): void {
    if (this.finished || this.stopRequested) return;
    this.stopRequested = true;
    this.changed();
  }

  finish(result: BookDockFinalizeResult | null): void {
    if (result) {
      // Files can also leave the dock another way after the count was taken.
      this.done = result.total;
      this.failed = result.failed;
      this.total = result.total + (result.notStarted ?? 0);
    }
    this.finished = true;
    this.currentTitle = null;
    this.changed();
  }

  progress(): BookDockFilingProgress {
    return {
      runId: this.runId,
      status: this.finished ? 'finished' : this.stopRequested ? 'stopping' : 'filing',
      total: this.total,
      done: this.done,
      failed: this.failed,
      currentTitle: this.currentTitle,
    };
  }

  private changed(): void {
    this.onChange(this.progress());
  }
}

type TrackedRun = { userId: number; run: BookDockFilingRun; result: BookDockFinalizeResult | null; expiry?: ReturnType<typeof setTimeout> };

/**
 * Fork. The filings people started from the Library Dock page, so the page can show how far one is,
 * stop it, and still get its result when a proxy cut the long request off. Kept in memory: a
 * restart ends the filing, and with it everything there is to show.
 */
@Injectable()
export class BookDockFilingRunsService implements OnModuleDestroy {
  private readonly logger = new Logger(BookDockFilingRunsService.name);
  private readonly runs = new Map<string, TrackedRun>();

  constructor(private readonly gateway: BookDockGateway) {}

  onModuleDestroy(): void {
    for (const tracked of this.runs.values()) clearTimeout(tracked.expiry);
    this.runs.clear();
  }

  async track(userId: number, runId: string, file: (run: BookDockFilingRun) => Promise<BookDockFinalizeResult>): Promise<BookDockFinalizeResult> {
    if (this.runs.has(runId)) throw new ConflictException('This filing was already started');
    const event = 'book_dock.finalize_run';
    const startedAt = Date.now();
    const run = new BookDockFilingRun(runId, (progress) => this.gateway.emitFiling(userId, progress));
    const tracked: TrackedRun = { userId, run, result: null };
    this.runs.set(runId, tracked);
    this.logger.log(`[${event}] [start] runId=${runId} userId=${userId} - filing started`);
    try {
      const result = await file(run);
      tracked.result = result;
      tracked.expiry = setTimeout(() => this.runs.delete(runId), FINISHED_RUN_KEPT_MS);
      tracked.expiry.unref();
      this.logger.log(
        `[${event}] [end] runId=${runId} userId=${userId} durationMs=${Date.now() - startedAt} total=${run.total} succeeded=${result.succeeded} failed=${result.failed} stopped=${run.stopRequested} - filing finished`,
      );
      return result;
    } catch (error) {
      this.runs.delete(runId);
      this.logger.error(
        `[${event}] [fail] runId=${runId} userId=${userId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - filing failed`,
      );
      throw error;
    } finally {
      run.finish(tracked.result);
    }
  }

  active(userId: number): BookDockFilingProgress[] {
    return [...this.runs.values()].filter((tracked) => tracked.userId === userId && !tracked.run.isFinished).map((tracked) => tracked.run.progress());
  }

  get(userId: number, runId: string): BookDockFilingRunState {
    const { run, result } = this.owned(userId, runId);
    return { progress: run.progress(), result };
  }

  /** The book being filed is finished first; the rest stay in the dock. */
  stop(userId: number, runId: string): BookDockFilingProgress {
    const { run } = this.owned(userId, runId);
    run.requestStop();
    return run.progress();
  }

  private owned(userId: number, runId: string): TrackedRun {
    const tracked = this.runs.get(runId);
    if (!tracked || tracked.userId !== userId) throw new NotFoundException('Filing not found');
    return tracked;
  }
}
