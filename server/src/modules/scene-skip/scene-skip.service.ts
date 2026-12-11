import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import {
  Permission,
  SCENE_SKIP_FEATURE,
  isContentBookFile,
  type SceneSkipPassages,
  type SceneSkipSection,
  type SceneSkipStatus,
} from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { SceneSkipScanRow } from '../../db/schema';
import { AiClient } from '../ai/ai-client.service';
import { isAiError, type AiSlotChoice } from '../ai/ai-client.types';
import { AiSettingsService } from '../ai/ai-settings.service';
import { BookService } from '../book/book.service';
import { ExplicitContentService } from '../explicit-content/explicit-content.service';
import { TextLocatorService } from '../position-converter/text-locator.service';
import { textStep } from '../story-guides/pipeline/text-step';
import { StoryTextService } from '../story-guides/story-text.service';
import { isStoryTextFormat } from '../story-guides/story-text.types';
import { finishScenes, locateScenes, type FoundScene, type LocatablePassage, type StoryRange } from './scene-skip-locate';
import { SCENE_SKIP_MAX_OUTPUT_TOKENS, SCENE_SKIP_SCHEMA, SCENE_SKIP_SYSTEM, parseScenes, sceneSkipUser } from './scene-skip-prompt';
import { SceneSkipRepository } from './scene-skip.repository';

const EVENT = 'scene_skip.scan';
/** Passages read at once. */
const LANES = 3;
/** A scan fails when the model turns down more than this share of the passages, since its scenes could not be trusted. */
const MAX_REFUSED_SHARE = 0.2;
/** Errors every later passage would meet too, so they stop the whole scan. */
const STOPPING = new Set<string>(['off', 'slot-empty', 'budget', 'provider-auth', 'model-missing', 'provider-down', 'quota', 'cancelled']);

function coded(errorCode: string, message: string): { message: string; errorCode: string } {
  return { message, errorCode };
}

export function mayScanScenes(user: Pick<RequestUser, 'active' | 'isSuperuser' | 'permissions'>): boolean {
  return user.active && (user.isSuperuser || user.permissions.includes(Permission.SceneSkipAccess));
}

function toStatus(row: SceneSkipScanRow | null, fileId: number | null, canScan: boolean): SceneSkipStatus {
  return {
    state: row ? (row.state as SceneSkipStatus['state']) : 'none',
    fileId,
    scenes: row?.state === 'ready' ? row.scenes : [],
    sections: row?.sections ?? [],
    done: row?.done ?? 0,
    total: row?.total ?? 0,
    error: row?.error ?? null,
    scannedAt: row?.finishedAt?.toISOString() ?? null,
    canScan,
  };
}

interface ScanPlan {
  key: string;
  passages: LocatablePassage[];
  ranges: StoryRange[];
  sections: SceneSkipSection[];
}

/**
 * Fork. Finds the sex scenes in a book's EPUB, a passage at a time, so the app can skip them in the
 * audiobook. A scan is kept per text key, shared by every copy of the same text, and runs in the
 * background; the app polls its status.
 */
@Injectable()
export class SceneSkipService implements OnModuleInit {
  private readonly logger = new Logger(SceneSkipService.name);
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly repository: SceneSkipRepository,
    private readonly books: BookService,
    private readonly texts: StoryTextService,
    private readonly ai: AiClient,
    private readonly aiSettings: AiSettingsService,
    private readonly explicit: ExplicitContentService,
    private readonly locator: TextLocatorService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    const failed = await this.repository.failStale();
    if (failed > 0) this.logger.log(`[${EVENT}] [end] stale=${failed} - scans left running by a restart marked failed`);
    // Fork: scans finished before books were marked explicit, or before a copy of the text was added.
    await this.markExplicit(() => this.repository.filesWithScenes());
  }

  async status(bookId: number, fileId: number | undefined, user: RequestUser): Promise<SceneSkipStatus> {
    await this.books.verifyBookAccess(bookId, user);
    const file = await this.pickFile(bookId, fileId);
    if (!file) return toStatus(null, null, false);
    const full = await this.texts.file(file.id);
    const cached = full ? await this.texts.cached(full) : null;
    const row = cached?.textKey ? await this.repository.find(cached.textKey) : null;
    return toStatus(row, file.id, mayScanScenes(user));
  }

  /** Starts a scan of the book's EPUB, unless one is running or done. `again` replaces a finished one. */
  async scan(bookId: number, fileId: number | undefined, again: boolean, user: RequestUser): Promise<SceneSkipStatus> {
    if (!mayScanScenes(user)) throw new ForbiddenException('You do not have permission to scan books for scenes');
    await this.books.verifyBookAccess(bookId, user);
    const file = await this.pickFile(bookId, fileId);
    if (!file) throw new BadRequestException('This book has no EPUB to scan');
    const full = await this.texts.file(file.id);
    if (!full) throw new NotFoundException(`Book file ${file.id} not found`);
    const plan = await this.plan(full);
    const existing = await this.repository.find(plan.key);
    if (existing && (existing.state === 'running' || (existing.state === 'ready' && !again))) {
      if (existing.state === 'ready' && existing.scenes.length > 0) await this.markExplicit(() => this.repository.filesWithText(plan.key));
      return toStatus(existing, file.id, true);
    }
    const choice = await this.slotChoice();
    const started = await this.repository.start(
      {
        textKey: plan.key,
        state: 'running',
        sections: plan.sections,
        total: plan.passages.length,
        startedBy: user.id,
      },
      again,
    );
    if (!started) return toStatus(await this.repository.find(plan.key), file.id, true);
    const run = this.run(plan, choice, bookId, user)
      .catch((error: unknown) => {
        this.logger.error(
          `[${EVENT}] [fail] bookId=${bookId} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - scene scan could not record its end`,
        );
      })
      .finally(() => this.running.delete(plan.key));
    this.running.set(plan.key, run);
    return toStatus(started, file.id, true);
  }

  /**
   * Fork. The scenes a finished scan of the book's EPUB found, each placed in the file so the reader
   * can open it, for a person to check why the book was marked explicit.
   */
  async passages(bookId: number, fileId: number | undefined, user: RequestUser): Promise<SceneSkipPassages> {
    if (!user.isSuperuser && !user.permissions.includes(Permission.LibraryEditMetadata)) {
      throw new ForbiddenException('You do not have permission to see why a book was marked explicit');
    }
    await this.books.verifyBookAccess(bookId, user);
    const file = await this.pickFile(bookId, fileId, fileId === undefined ? await this.explicit.flaggedFile(bookId) : null);
    const full = file ? await this.texts.file(file.id) : null;
    const cached = full ? await this.texts.cached(full) : null;
    const row = cached?.textKey ? await this.repository.find(cached.textKey) : null;
    if (!file || !row || row.state !== 'ready') return { fileId: file?.id ?? null, scannedAt: null, passages: [] };
    const places =
      (await this.locator.placeQuotes(
        file.id,
        row.scenes.map((scene) => ({ text: scene.first })),
      )) ?? [];
    const titles = new Map(row.sections.map((section) => [section.section, section.title]));
    return {
      fileId: file.id,
      scannedAt: row.finishedAt?.toISOString() ?? null,
      passages: row.scenes.map((scene, at) => ({
        chapter: titles.get(scene.section) ?? null,
        percent: Math.round(scene.from * 100),
        first: scene.first,
        cfi: places[at]?.cfi ?? null,
      })),
    };
  }

  /** Marking is extra to the scan, so a failure is logged and the scan keeps its result. */
  private async markExplicit(files: () => Promise<{ bookId: number; fileId: number }[]>): Promise<void> {
    try {
      await this.explicit.markScanned(await files());
    } catch (error) {
      this.logger.warn(
        `[explicit.mark_scanned] [fail] errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - books not marked explicit`,
      );
    }
  }

  /** Waits for scans this process started; for tests. */
  async idle(): Promise<void> {
    await Promise.all([...this.running.values()]);
  }

  private async slotChoice(): Promise<AiSlotChoice> {
    if (!(await this.aiSettings.isFeatureEnabled(SCENE_SKIP_FEATURE))) {
      throw new ForbiddenException(coded('SCENE_SKIP_AI_OFF', 'Scene skip is turned off in AI settings'));
    }
    try {
      return await this.ai.resolveSlot('sensitive');
    } catch (error) {
      if (isAiError(error) && error.code === 'slot-empty') {
        throw new ForbiddenException(coded('SCENE_SKIP_NO_MODEL', 'No model is chosen for the Sensitive slot in AI settings'));
      }
      throw error;
    }
  }

  private async pickFile(bookId: number, fileId: number | undefined, preferred: number | null = null) {
    const files = (await this.repository.files(bookId)).filter((file) => isContentBookFile(file) && isStoryTextFormat(file.format));
    if (fileId !== undefined) return files.find((file) => file.id === fileId) ?? null;
    const marking = preferred === null ? undefined : files.find((file) => file.id === preferred);
    if (marking) return marking;
    return files.find((file) => file.format?.toLowerCase() === 'epub') ?? files[0] ?? null;
  }

  private async plan(file: Parameters<StoryTextService['read']>[0]): Promise<ScanPlan> {
    // Saves the file's text key first, so status finds the scan as soon as it starts.
    await this.texts.current(file);
    const read = await this.texts.read(file);
    const { passages } = textStep(read.book, read.sections, read.key);
    const bySection = new Map(read.book.sections.map((section) => [section.index, section]));
    return {
      key: read.key,
      passages: passages.map((passage) => {
        const section = bySection.get(passage.s);
        return {
          s: passage.s,
          start: passage.start,
          end: passage.end,
          text: passage.text,
          raw: (section?.text ?? '').slice(passage.start, passage.end),
          breaks: (section?.blocks ?? []).filter((at) => at > passage.start && at < passage.end).map((at) => at - passage.start),
        };
      }),
      ranges: read.sections.map((section) => ({ s: section.s, start: section.start, end: section.end })),
      sections: read.sections.map((section) => ({ section: section.s, chars: section.chars, title: section.title })),
    };
  }

  /** Progress is only for show, so a failed write must not stop a lane mid-scan. */
  private async saveProgress(key: string, done: number): Promise<void> {
    try {
      await this.repository.progress(key, done);
    } catch (error) {
      this.logger.warn(
        `[${EVENT}] [fail] errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - scan progress not saved`,
      );
    }
  }

  private async run(plan: ScanPlan, choice: AiSlotChoice, bookId: number, user: RequestUser): Promise<void> {
    const startedAt = Date.now();
    this.logger.log(`[${EVENT}] [start] bookId=${bookId} userId=${user.id} passages=${plan.passages.length} - scene scan started`);
    const found: FoundScene[] = [];
    let next = 0;
    let done = 0;
    let refused = 0;
    let failed = 0;
    let cost = 0;
    let costKnown = true;
    let model: string | null = null;
    let stop: string | null = null;
    const lane = async () => {
      while (stop === null && next < plan.passages.length) {
        const passage = plan.passages[next++];
        try {
          const result = await this.ai.complete({
            feature: SCENE_SKIP_FEATURE,
            slot: 'sensitive',
            use: choice,
            system: SCENE_SKIP_SYSTEM,
            user: sceneSkipUser(passage.text),
            schema: SCENE_SKIP_SCHEMA,
            maxOutputTokens: SCENE_SKIP_MAX_OUTPUT_TOKENS,
            userId: user.id,
          });
          model = result.model;
          if (result.usage.cost === undefined) costKnown = false;
          else cost += result.usage.cost;
          const quoted = result.finish === 'refused' || result.finish === 'filtered' ? null : parseScenes(result.json);
          if (quoted === null) refused++;
          else found.push(...locateScenes(passage, quoted));
        } catch (error) {
          if (isAiError(error) && error.spent) {
            if (error.spent.cost === undefined) costKnown = false;
            else cost += error.spent.cost;
          }
          if (isAiError(error) && STOPPING.has(error.code)) stop ??= error.message;
          else failed++;
        }
        done++;
        const allowed = plan.passages.length * MAX_REFUSED_SHARE;
        if (refused + failed > allowed) {
          stop ??=
            refused >= failed
              ? 'The model turned down too much of the book. Pick another model for the Sensitive slot in Settings > AI.'
              : 'Too many passages could not be read. Try again later, or pick another model for the Sensitive slot.';
        }
        if (done % 5 === 0) await this.saveProgress(plan.key, done);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(LANES, plan.passages.length) }, lane));
      const costMicros = costKnown ? Math.round(cost * 1_000_000) : null;
      if (stop !== null) {
        await this.repository.finish(plan.key, { state: 'failed', scenes: [], done, error: stop, model, costMicros });
        this.logger.warn(
          `[${EVENT}] [fail] bookId=${bookId} durationMs=${Date.now() - startedAt} errorClass=ScanStopped error="${sanitizeLogValue(stop)}" - scene scan stopped`,
        );
        return;
      }
      const scenes = finishScenes(found, plan.ranges);
      await this.repository.finish(plan.key, { state: 'ready', scenes, done, error: null, model, costMicros });
      if (scenes.length > 0) await this.markExplicit(() => this.repository.filesWithText(plan.key));
      this.logger.log(
        `[${EVENT}] [end] bookId=${bookId} durationMs=${Date.now() - startedAt} scenes=${scenes.length} refused=${refused} failed=${failed} costMicros=${costMicros ?? 'unknown'} - scene scan finished`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.finish(plan.key, { state: 'failed', scenes: [], done, error: 'The scan could not finish.', model, costMicros: null });
      this.logger.error(
        `[${EVENT}] [fail] bookId=${bookId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(message)}" - scene scan failed`,
      );
    }
  }
}
