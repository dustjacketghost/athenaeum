import { ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { isContentBookFile, type SceneSkipBulkEstimate, type SceneSkipBulkResult, type SceneSkipQueueStatus } from '@bookorbit/types';

import type { BulkSelectionDto } from '../../common/dto/bulk-selection.dto';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { isAiError } from '../ai/ai-client.types';
import { BookService } from '../book/book.service';
import { ExplicitContentService } from '../explicit-content/explicit-content.service';
import { isStoryTextFormat } from '../story-guides/story-text.types';
import { FALLBACK_WORDS, estimateScanCost, knownWords, textSizeOfWords } from './scene-skip-estimate';
import { SceneSkipRuleService } from './scene-skip-rule.service';
import { SceneSkipRepository, type SceneSkipBookText } from './scene-skip.repository';
import { SceneSkipService, mayScanScenes, type ScanOutcome } from './scene-skip.service';

const EVENT = 'scene_skip.queue';
/** Books whose files are looked up in one query. */
const BATCH = 1_000;
/** Queue errors that every later book would meet too, so the queue waits until someone starts it again. */
const STOPPING_CODES = new Set(['SCENE_SKIP_AI_OFF', 'SCENE_SKIP_NO_MODEL']);

interface Selection {
  bookIds: number[];
  /** The EPUB each book would be scanned from. */
  files: Map<number, SceneSkipBookText>;
  scanned: number;
  waiting: number;
  noEpub: number;
  notMatching: number;
}

/** The file a book is scanned from: its first EPUB, else its first other text file, as the scan picks it. */
function pickText(rows: readonly SceneSkipBookText[]): SceneSkipBookText | null {
  const texts = rows.filter((row) => isContentBookFile(row) && isStoryTextFormat(row.format));
  return texts.find((row) => row.format?.toLowerCase() === 'epub') ?? texts[0] ?? null;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | null {
  if (isAiError(error)) return error.code;
  if (error instanceof ForbiddenException) {
    const body = error.getResponse();
    if (typeof body === 'object' && body !== null && 'errorCode' in body) return String((body as { errorCode: unknown }).errorCode);
  }
  return null;
}

/**
 * Fork. Scans of many books asked for at once from the website: what they would cost, and a queue
 * that scans them one book at a time, in the order asked, and picks up again after a restart.
 */
@Injectable()
export class SceneSkipQueueService implements OnModuleInit {
  private readonly logger = new Logger(SceneSkipQueueService.name);
  private working: Promise<void> | null = null;
  private paused: string | null = null;

  constructor(
    private readonly repository: SceneSkipRepository,
    private readonly scans: SceneSkipService,
    private readonly rule: SceneSkipRuleService,
    private readonly books: BookService,
    private readonly explicit: ExplicitContentService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.wake();
  }

  async estimate(dto: BulkSelectionDto, onlyMatching: boolean, user: RequestUser): Promise<SceneSkipBulkEstimate> {
    const selection = await this.select(dto, onlyMatching, user);
    const slot = await this.scans.sensitiveSlot();
    const history = await this.repository.costHistory(slot.model);
    let chars = 0;
    let passages = 0;
    let guessed = 0;
    const known: number[] = [];
    for (const text of selection.files.values()) {
      const words = knownWords(text.words, text.pageCount);
      if (words === null) guessed++;
      else known.push(words);
    }
    const typical = known.length > 0 ? known.reduce((sum, words) => sum + words, 0) / known.length : FALLBACK_WORDS;
    for (const words of [...known, ...Array.from({ length: guessed }, () => typical)]) {
      const size = textSizeOfWords(words);
      chars += size.chars;
      passages += size.passages;
    }
    const guess = selection.files.size === 0 ? { cost: 0, basis: null } : estimateScanCost(chars, passages, history, slot.prices);
    return {
      books: selection.bookIds.length,
      toScan: selection.files.size,
      scanned: selection.scanned,
      waiting: selection.waiting,
      noEpub: selection.noEpub,
      notMatching: selection.notMatching,
      cost: guess.cost,
      model: slot.model,
      basis: guess.basis,
      guessed,
    };
  }

  async enqueue(dto: BulkSelectionDto, onlyMatching: boolean, user: RequestUser): Promise<SceneSkipBulkResult> {
    const startedAt = Date.now();
    await this.scans.sensitiveSlot();
    const selection = await this.select(dto, onlyMatching, user);
    const rows = [...selection.files.values()].map((text) => ({ bookId: text.bookId, fileId: text.fileId, requestedBy: user.id }));
    const queued = await this.repository.enqueue(rows);
    this.paused = null;
    this.wake();
    const waiting = await this.repository.queuedCount();
    this.logger.log(
      `[${EVENT}] [end] userId=${user.id} books=${selection.bookIds.length} onlyMatching=${onlyMatching} durationMs=${Date.now() - startedAt} queued=${queued} waiting=${waiting} - books queued for scene scans`,
    );
    return { queued, waiting };
  }

  async status(): Promise<SceneSkipQueueStatus> {
    return { waiting: await this.repository.queuedCount(), paused: this.paused };
  }

  /** Starts a stopped queue again. */
  async resume(): Promise<SceneSkipQueueStatus> {
    this.paused = null;
    this.wake();
    return this.status();
  }

  /** Empties the queue. The book being scanned now finishes. */
  async clear(user: RequestUser): Promise<SceneSkipQueueStatus> {
    const removed = await this.repository.clearQueue();
    this.paused = null;
    this.logger.log(`[${EVENT}] [end] userId=${user.id} removed=${removed} - scene scan queue cleared`);
    return this.status();
  }

  /** Waits for the queue to stop; for tests. */
  async idle(): Promise<void> {
    while (this.working) await this.working;
  }

  private async select(dto: BulkSelectionDto, onlyMatching: boolean, user: RequestUser): Promise<Selection> {
    if (!mayScanScenes(user)) throw new ForbiddenException('You do not have permission to scan books for scenes');
    const bookIds = [...new Set(await this.books.resolveSelectionToIds(dto, user, 'viewer'))];
    const visible = await this.explicit.visibleBookIds(bookIds, user);
    if (bookIds.some((bookId) => !visible.has(bookId))) throw new NotFoundException('One or more books were not found');
    const matching = onlyMatching ? await this.rule.matching(bookIds) : null;
    const selection: Selection = { bookIds, files: new Map(), scanned: 0, waiting: 0, noEpub: 0, notMatching: 0 };
    for (let at = 0; at < bookIds.length; at += BATCH) {
      const batch = bookIds.slice(at, at + BATCH);
      const byBook = new Map<number, SceneSkipBookText[]>();
      for (const row of await this.repository.bookTexts(batch)) byBook.set(row.bookId, [...(byBook.get(row.bookId) ?? []), row]);
      const queued = await this.repository.queuedAmong(batch);
      for (const bookId of batch) {
        const text = pickText(byBook.get(bookId) ?? []);
        if (!text) selection.noEpub++;
        else if (matching && !matching.has(bookId)) selection.notMatching++;
        else if (text.scanState === 'ready') selection.scanned++;
        else if (text.scanState === 'running' || queued.has(bookId)) selection.waiting++;
        else selection.files.set(bookId, text);
      }
    }
    return selection;
  }

  /** Starts working through the queue unless it is already, or stopped. */
  private wake(): void {
    if (this.working || this.paused) return;
    this.working = this.work()
      .catch((error: unknown) => {
        this.logger.error(
          `[${EVENT}] [fail] errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(errorText(error))}" - scene scan queue stopped`,
        );
      })
      .finally(() => {
        this.working = null;
      });
  }

  private async work(): Promise<void> {
    for (;;) {
      if (this.paused) return;
      const next = await this.repository.nextQueued();
      if (!next) return;
      if (next.requestedBy === null || next.fileId === null) {
        await this.repository.dequeue(next.bookId);
        continue;
      }
      let outcome: ScanOutcome | null = null;
      try {
        const started = await this.scans.begin(next.bookId, next.fileId, false, next.requestedBy);
        if (started.finished) outcome = await started.finished;
      } catch (error) {
        const code = errorCode(error);
        if (code !== null && STOPPING_CODES.has(code)) {
          this.paused = errorText(error);
          this.logger.warn(
            `[${EVENT}] [fail] bookId=${next.bookId} errorClass=QueuePaused error="${sanitizeLogValue(this.paused)}" - scene scan queue paused`,
          );
          return;
        }
        this.logger.warn(
          `[${EVENT}] [fail] bookId=${next.bookId} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(errorText(error))}" - queued book skipped`,
        );
      }
      await this.repository.dequeue(next.bookId);
      if (outcome?.stoppedBy) {
        this.paused = outcome.error;
        this.logger.warn(
          `[${EVENT}] [fail] bookId=${next.bookId} errorClass=QueuePaused error="${sanitizeLogValue(outcome.error)}" - scene scan queue paused`,
        );
        return;
      }
    }
  }
}
