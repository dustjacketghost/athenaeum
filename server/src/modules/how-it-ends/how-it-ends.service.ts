import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Permission, STORY_GUIDE_FEATURE, isContentBookFile, type HowItEndsEstimate, type HowItEndsStatus } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { BookEndingRow, BookFileTextRow } from '../../db/schema';
import { AiClient } from '../ai/ai-client.service';
import { isAiError, type AiResult, type AiSlotChoice } from '../ai/ai-client.types';
import { AiSettingsService } from '../ai/ai-settings.service';
import { BookService } from '../book/book.service';
import { chapterIndexFromSpineStep, parseCfi } from '../position-converter/cfi.utils';
import { textStep } from '../story-guides/pipeline/text-step';
import { StoryTextService, type StoryTextRead } from '../story-guides/story-text.service';
import { isStoryTextFormat, type StoryTextFile } from '../story-guides/story-text.types';
import { estimateEndingCost } from './how-it-ends-estimate';
import {
  ENDING_MAX_OUTPUT_TOKENS,
  ENDING_SCHEMA,
  ENDING_SYSTEM,
  NOTES_MAX_OUTPUT_TOKENS,
  NOTES_SYSTEM,
  endingUser,
  notesUser,
  parseEnding,
  type WrittenEnding,
} from './how-it-ends-prompt';
import { startPoint, unreadChunks, type StartPoint, type StoppedAt } from './how-it-ends-text';
import { HowItEndsRepository, type EndingFile, type EndingSpot } from './how-it-ends.repository';

const EVENT = 'how_it_ends.write';
/** Stretches read at once. */
const LANES = 4;
/** About three million characters, several long novels: past this the ebook is a collection, not one story. */
const MAX_CHUNKS = 80;
/** With more of the rest missing than this, the summary would not be worth reading. */
const MAX_MISSED_SHARE = 1 / 3;
/** Errors every later request would meet too. */
const STOPPING = new Set<string>(['off', 'slot-empty', 'budget', 'provider-auth', 'model-missing', 'provider-down', 'quota', 'cancelled']);

/** Errors whose words the AI client writes itself, so they are safe to show; a provider's own text can name internal hosts. */
const READER_SAFE = new Set<string>(['off', 'slot-empty', 'budget', 'provider-auth', 'model-missing', 'quota']);

const REFUSED = 'The AI model would not read enough of this book. A different backup model in the AI settings may.';
const FAILED = 'The AI model could not write this. Try again later.';

function coded(errorCode: string, message: string): { message: string; errorCode: string } {
  return { message, errorCode };
}

export function mayWriteEndings(user: Pick<RequestUser, 'active' | 'isSuperuser' | 'permissions'>): boolean {
  return user.active && (user.isSuperuser || user.permissions.includes(Permission.LibraryGenerateStoryGuide));
}

/** What the reader's position says about where in `file` they stopped. */
export function stoppedAt(spot: EndingSpot, fileId: number): StoppedAt {
  const same = spot.fileId === fileId;
  const parsed = same && spot.cfi ? parseCfi(spot.cfi) : null;
  return { fraction: spot.percentage / 100, section: parsed ? chapterIndexFromSpineStep(parsed.spineStep) : null, estimated: !same };
}

/** Why a summary was given up on, in words for the reader. */
class EndingStopped extends Error {}

/** What the requests of one summary cost together. */
class Bill {
  private dollars = 0;
  private known = true;
  model: string | null = null;

  add(usage: AiResult['usage'] | undefined): void {
    if (!usage) return;
    if (usage.cost === undefined) this.known = false;
    else this.dollars += usage.cost;
  }

  get micros(): number | null {
    return this.known ? Math.round(this.dollars * 1_000_000) : null;
  }
}

interface Source {
  file: EndingFile | null;
  text: StoryTextFile | null;
  spot: EndingSpot | null;
}

interface Plan {
  source: Source;
  cached: BookFileTextRow | null;
  start: StartPoint;
  chunks: string[];
  fast: AiSlotChoice;
}

/**
 * Fork. "How does it end?": what happens in the rest of a book its reader gave up on. The unread
 * part of the ebook is read in stretches with the fast model, and the notes on them are turned into
 * the summary with the careful one, so no story guide is needed. It runs in the background; the app
 * polls its status.
 */
@Injectable()
export class HowItEndsService implements OnModuleInit {
  private readonly logger = new Logger(HowItEndsService.name);
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly repository: HowItEndsRepository,
    private readonly books: BookService,
    private readonly texts: StoryTextService,
    private readonly ai: AiClient,
    private readonly aiSettings: AiSettingsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    const failed = await this.repository.failStale();
    if (failed > 0) this.logger.log(`[${EVENT}] [end] stale=${failed} - summaries left running by a restart marked failed`);
  }

  async status(bookId: number, user: RequestUser): Promise<HowItEndsStatus> {
    await this.books.verifyBookAccess(bookId, user);
    const [source, row, enabled] = await Promise.all([
      this.source(bookId, user),
      this.repository.find(user.id, bookId),
      this.aiSettings.isFeatureEnabled(STORY_GUIDE_FEATURE),
    ]);
    const cached = source.text ? await this.texts.cached(source.text) : null;
    return this.toStatus(row, source, cached, enabled && mayWriteEndings(user));
  }

  /** Starts writing from section `from`, or from where the reader stopped. */
  async write(bookId: number, from: number | undefined, user: RequestUser): Promise<HowItEndsStatus> {
    const { source, cached, start, chunks, fast } = await this.plan(bookId, from, user);
    const row = await this.repository.start({ userId: user.id, bookId, fromSection: start.section, total: chunks.length });
    if (row) {
      const run = this.run(bookId, user.id, chunks, fast)
        .catch((error: unknown) => {
          this.logger.error(
            `[${EVENT}] [fail] bookId=${bookId} userId=${user.id} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - summary could not record its end`,
          );
        })
        .finally(() => this.running.delete(run));
      this.running.add(run);
    }
    return this.toStatus(row ?? (await this.repository.find(user.id, bookId)), source, cached, true);
  }

  /** What writing from section `from` would cost. Nothing is sent to the AI models. */
  async estimate(bookId: number, from: number | undefined, user: RequestUser): Promise<HowItEndsEstimate> {
    const { start, chunks, fast } = await this.plan(bookId, from, user);
    const writer = (await this.carefulChoice()) ?? fast;
    const history = await this.repository.costHistory(writer.model);
    return { from: start.section, cost: estimateEndingCost(chunks, { notes: fast.prices, ending: writer.prices }, history) };
  }

  /** Waits for summaries this process started; for tests. */
  async idle(): Promise<void> {
    await Promise.all([...this.running]);
  }

  /** Everything a summary needs before the first request: who may, which ebook, and the stretches to read. */
  private async plan(bookId: number, from: number | undefined, user: RequestUser): Promise<Plan> {
    if (!mayWriteEndings(user)) throw new ForbiddenException('You do not have permission to have summaries written');
    await this.books.verifyBookAccess(bookId, user);
    const source = await this.source(bookId, user);
    if (!source.file || !source.text) throw new NotFoundException(coded('HOW_IT_ENDS_NO_EBOOK', 'This book has no ebook to read the rest from'));
    const fast = await this.slotChoice('fast');

    // Saves what the text holds first, so the status can list its chapters.
    const cached = await this.texts.current(source.text);
    const read = await this.readText(source.text);
    const start = this.start(read, from, source);
    const chunks = unreadChunks(textStep(read.book, read.sections, read.key), start);
    if (chunks.length === 0) throw new UnprocessableEntityException(coded('HOW_IT_ENDS_NOTHING_LEFT', 'There is nothing left to read from there'));
    if (chunks.length > MAX_CHUNKS) {
      throw new UnprocessableEntityException(coded('HOW_IT_ENDS_TOO_LONG', 'Too much of this ebook is left to read at once. Pick a later chapter'));
    }
    return { source, cached, start, chunks, fast };
  }

  private toStatus(row: BookEndingRow | null, source: Source, cached: BookFileTextRow | null, canWrite: boolean): HowItEndsStatus {
    const readable = source.file !== null && (cached === null || cached.outcome === 'ready');
    const sections = readable ? (cached?.sections ?? []) : [];
    const spot = source.spot;
    const stopped = spot && source.file ? startPoint(sections, stoppedAt(spot, source.file.id)) : null;
    const ready = row?.state === 'ready';
    return {
      state: (row?.state as HowItEndsStatus['state'] | undefined) ?? 'none',
      hasEbook: readable,
      canWrite: canWrite && readable,
      progress: spot ? spot.percentage / 100 : null,
      sections: sections.map((section) => ({ section: section.s, title: section.title })),
      stoppedIn: stopped?.section ?? null,
      from: row?.fromSection ?? null,
      ending: ready ? row.ending : null,
      story: ready ? row.story : [],
      done: row?.done ?? 0,
      total: row?.total ?? 0,
      missed: row?.missed ?? 0,
      error: row?.state === 'failed' ? row.error : null,
      writtenAt: ready ? (row.finishedAt?.toISOString() ?? null) : null,
    };
  }

  /** The ebook to read, the book's own before a linked edition's, and where the reader got to in any copy they can see. */
  private async source(bookId: number, user: RequestUser): Promise<Source> {
    const visible = [bookId];
    for (const id of await this.repository.linkedBookIds(bookId)) {
      try {
        await this.books.verifyBookAccess(id, user);
        visible.push(id);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    const [files, spot] = await Promise.all([this.repository.files(visible), this.repository.latestSpot(user.id, visible)]);
    const readable = files.filter((file) => isContentBookFile(file) && isStoryTextFormat(file.format));
    const own = readable.filter((file) => file.bookId === bookId);
    const pool = own.length > 0 ? own : readable;
    const file = pool.find((candidate) => candidate.format?.toLowerCase() === 'epub') ?? pool[0] ?? null;
    return { file, text: file ? await this.texts.file(file.id) : null, spot };
  }

  private start(read: StoryTextRead, from: number | undefined, source: Source): StartPoint {
    if (from !== undefined) {
      const section = read.sections.find((candidate) => candidate.s === from);
      if (!section) throw new UnprocessableEntityException(coded('HOW_IT_ENDS_NO_CHAPTER', 'This ebook has no such chapter'));
      return { section: section.s, offset: section.start };
    }
    const at: StoppedAt = source.spot ? stoppedAt(source.spot, source.file!.id) : { fraction: 0, section: null, estimated: false };
    const start = startPoint(read.sections, at);
    if (!start) throw new UnprocessableEntityException(coded('HOW_IT_ENDS_NOTHING_LEFT', 'There is nothing left to read from there'));
    return start;
  }

  private async readText(file: StoryTextFile): Promise<StoryTextRead> {
    try {
      return await this.texts.read(file);
    } catch (error) {
      this.logger.warn(
        `[${EVENT}] [fail] fileId=${file.id} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - ebook could not be read`,
      );
      throw new UnprocessableEntityException(coded('HOW_IT_ENDS_UNREADABLE', "This book's ebook could not be read"));
    }
  }

  private async slotChoice(slot: 'fast' | 'careful'): Promise<AiSlotChoice> {
    if (!(await this.aiSettings.isFeatureEnabled(STORY_GUIDE_FEATURE))) {
      throw new ForbiddenException(coded('HOW_IT_ENDS_AI_OFF', 'Story guides are turned off in the AI settings'));
    }
    try {
      return await this.ai.resolveSlot(slot);
    } catch (error) {
      if (isAiError(error) && error.code === 'slot-empty') {
        throw new ServiceUnavailableException(coded('HOW_IT_ENDS_NO_MODEL', 'No AI model is chosen in the AI settings'));
      }
      throw error;
    }
  }

  private carefulChoice(): Promise<AiSlotChoice | null> {
    return this.ai.resolveSlot('careful').catch((error: unknown) => {
      if (isAiError(error) && error.code === 'slot-empty') return null;
      throw error;
    });
  }

  private async run(bookId: number, userId: number, chunks: readonly string[], fast: AiSlotChoice): Promise<void> {
    const startedAt = Date.now();
    this.logger.log(`[${EVENT}] [start] bookId=${bookId} userId=${userId} stretches=${chunks.length} - writing how the book ends`);
    const bill = new Bill();
    let missed = 0;
    let done = 0;
    try {
      const notes = await this.takeNotes(chunks, fast, userId, bill, async () => {
        done++;
        await this.saveProgress(userId, bookId, done);
      });
      missed = notes.filter((note) => note === null).length;
      if (notes.at(-1) === null || missed > notes.length * MAX_MISSED_SHARE) throw new EndingStopped(REFUSED);
      const { ending, story } = await this.writeEnding(notes, fast, userId, bill);
      await this.repository.finish(userId, bookId, {
        state: 'ready',
        ending,
        story,
        done,
        missed,
        error: null,
        model: bill.model,
        costMicros: bill.micros,
      });
      this.logger.log(
        `[${EVENT}] [end] bookId=${bookId} userId=${userId} durationMs=${Date.now() - startedAt} stretches=${chunks.length} missed=${missed} costMicros=${bill.micros ?? 'unknown'} - how the book ends written`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[${EVENT}] [fail] bookId=${bookId} userId=${userId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(message)}" - how the book ends not written`,
      );
      await this.repository.finish(userId, bookId, {
        state: 'failed',
        ending: null,
        story: [],
        done,
        missed,
        error: error instanceof EndingStopped || (isAiError(error) && READER_SAFE.has(error.code)) ? message : FAILED,
        model: bill.model,
        costMicros: bill.micros,
      });
    }
  }

  /** Notes on every stretch, in order; null where the model would not read one. Throws on an error the rest would meet too. */
  private async takeNotes(
    chunks: readonly string[],
    fast: AiSlotChoice,
    userId: number,
    bill: Bill,
    onDone: () => Promise<void>,
  ): Promise<(string | null)[]> {
    const notes: (string | null)[] = chunks.map(() => null);
    let next = 0;
    const stopped: { by: Error | null } = { by: null };
    const lane = async () => {
      while (stopped.by === null && next < chunks.length) {
        const at = next++;
        try {
          const result = await this.ai.complete({
            feature: STORY_GUIDE_FEATURE,
            slot: 'fast',
            use: fast,
            system: NOTES_SYSTEM,
            user: notesUser(chunks[at]!, at + 1, chunks.length),
            maxOutputTokens: NOTES_MAX_OUTPUT_TOKENS,
            effort: 'low',
            userId,
          });
          bill.add(result.usage);
          const declined = result.finish === 'refused' || result.finish === 'filtered';
          notes[at] = declined ? null : result.text.trim() || null;
        } catch (error) {
          if (!isAiError(error)) throw error;
          bill.add(error.spent);
          if (STOPPING.has(error.code)) stopped.by ??= error;
        }
        await onDone();
      }
    };
    await Promise.all(Array.from({ length: Math.min(LANES, chunks.length) }, lane));
    if (stopped.by !== null) throw stopped.by;
    return notes;
  }

  /** The careful model writes better prose; the fast one stands in when there is none or it declines. */
  private async writeEnding(notes: readonly (string | null)[], fast: AiSlotChoice, userId: number, bill: Bill): Promise<WrittenEnding> {
    const careful = await this.carefulChoice();
    let last: Error = new EndingStopped(FAILED);
    for (const choice of careful ? [careful, fast] : [fast]) {
      try {
        const result = await this.ai.complete({
          feature: STORY_GUIDE_FEATURE,
          slot: choice.slot,
          use: choice,
          system: ENDING_SYSTEM,
          user: endingUser(notes),
          schema: ENDING_SCHEMA,
          maxOutputTokens: choice.slot === 'careful' ? ENDING_MAX_OUTPUT_TOKENS.careful : ENDING_MAX_OUTPUT_TOKENS.fast,
          effort: 'medium',
          userId,
        });
        bill.add(result.usage);
        const declined = result.finish === 'refused' || result.finish === 'filtered';
        const written = declined ? null : parseEnding(result.json);
        if (written) {
          // The name the slot goes by: a provider may answer with a dated one that no later estimate would find.
          bill.model = choice.model;
          return written;
        }
        last = new EndingStopped(declined ? REFUSED : FAILED);
      } catch (error) {
        if (!isAiError(error)) throw error;
        bill.add(error.spent);
        if (error.code === 'budget' || error.code === 'off') throw error;
        last = error;
      }
    }
    throw last;
  }

  /** Progress is only for show, so a failed write must not stop the summary. */
  private async saveProgress(userId: number, bookId: number, done: number): Promise<void> {
    try {
      await this.repository.progress(userId, bookId, done);
    } catch (error) {
      this.logger.warn(
        `[${EVENT}] [fail] bookId=${bookId} userId=${userId} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - progress not saved`,
      );
    }
  }
}
