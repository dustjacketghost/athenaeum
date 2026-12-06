import {
  BadGatewayException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Permission,
  SERIES_RECAP_MAX_EARLIER,
  STORY_GUIDE_FEATURE,
  compareSeriesIndices,
  type BookCard,
  type SeriesRecapBook,
  type SeriesRecapResponse,
  type SeriesRecapSeries,
  type StoryGuidePayloadV1,
  type StoryGuideWebContent,
  type StoryRecap,
} from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { StoryRecapRow } from '../../db/schema';
import { AiClient } from '../ai/ai-client.service';
import { isAiError, type AiSlotChoice } from '../ai/ai-client.types';
import { BookService } from '../book/book.service';
import { SeriesService } from '../series/series.service';
import { StoryGuidesService } from '../story-guides/story-guides.service';
import { STORY_RECAP_SYSTEM, canRecap, cleanRecap, storyRecapUser } from './story-recap-prompt';
import { StoryRecapRepository, type BookSeriesPlace, type GuideSource } from './story-recap.repository';

/** Series pages read while looking for the books before this one; 500 books is a very long series. */
const MAX_SERIES_PAGES = 5;
const SERIES_PAGE_SIZE = 100;
const MAX_OUTPUT_TOKENS: Record<'fast' | 'careful', number> = { fast: 2_000, careful: 6_000 };

export function mayWriteRecaps(user: Pick<RequestUser, 'active' | 'isSuperuser' | 'permissions'>): boolean {
  return user.active && (user.isSuperuser || user.permissions.includes(Permission.LibraryGenerateStoryGuide));
}

function coded(errorCode: string, message: string): { message: string; errorCode: string } {
  return { message, errorCode };
}

function toRecap(row: StoryRecapRow, source: GuideSource): StoryRecap {
  return { text: row.text, writtenAt: row.writtenAt.toISOString(), outdated: row.guideBuiltAt.getTime() < source.builtAt.getTime() };
}

/** Earlier volumes only: chapters and issues of a series are not books to recap. */
function isEarlierVolume(card: BookCard, current: string): boolean {
  if (card.seriesUnit === 'chapter' || card.seriesUnit === 'issue') return false;
  return card.seriesIndex !== null && compareSeriesIndices(card.seriesIndex, current) < 0;
}

/**
 * Fork. "Previously in this series" and the web app's view of a story guide. A recap is written
 * once per guide from its chapter summaries and character notes, and kept for everyone who can see
 * the book.
 */
@Injectable()
export class StoryRecapService {
  private readonly logger = new Logger(StoryRecapService.name);

  constructor(
    private readonly repository: StoryRecapRepository,
    private readonly books: BookService,
    private readonly series: SeriesService,
    private readonly guides: StoryGuidesService,
    private readonly ai: AiClient,
  ) {}

  async seriesRecap(bookId: number, user: RequestUser): Promise<SeriesRecapResponse> {
    await this.books.verifyBookAccess(bookId, user);
    const places = (await this.repository.seriesOf(bookId)).filter((place) => place.seriesIndex !== null);
    const grouped = await Promise.all(places.map((place) => this.earlierGroups(place, bookId, user)));
    const candidates = [...new Set(grouped.flat(2).map((card) => card.id))];
    const sources = await this.accessibleSources(candidates, user);
    const chosen = new Map<number, GuideSource>();
    for (const source of sources) if (!chosen.has(source.forBookId)) chosen.set(source.forBookId, source);
    const recaps = await this.repository.recaps([...new Set([...chosen.values()].map((source) => source.textKey))]);

    const series: SeriesRecapSeries[] = [];
    places.forEach((place, i) => {
      const earlier = grouped[i]!.map((group) => this.describe(group, chosen, recaps));
      if (earlier.length > 0) series.push({ seriesId: place.seriesId, seriesName: place.seriesName, seriesIndex: place.seriesIndex, earlier });
    });
    return { series, canWrite: mayWriteRecaps(user) };
  }

  async writeRecap(bookId: number, user: RequestUser): Promise<StoryRecap> {
    await this.books.verifyBookAccess(bookId, user);
    const source = (await this.accessibleSources([bookId], user))[0];
    if (!source) throw new NotFoundException(coded('STORY_RECAP_NO_GUIDE', 'This book has no story guide yet'));
    const guide = await this.guideOf(source, user);
    if (!canRecap(guide)) {
      throw new UnprocessableEntityException(coded('STORY_RECAP_NO_SUMMARIES', 'This story guide has no chapter summaries'));
    }
    const [place, title] = await Promise.all([this.repository.seriesOf(bookId).then((places) => places[0] ?? null), this.repository.title(bookId)]);

    const started = Date.now();
    this.logger.log(`[story_recap.write] [start] bookId=${bookId} userId=${user.id} sourceBookId=${source.sourceBookId} - writing recap`);
    try {
      const choice = await this.slotChoice();
      const result = await this.ai.complete({
        feature: STORY_GUIDE_FEATURE,
        slot: choice.slot,
        use: choice,
        system: STORY_RECAP_SYSTEM,
        user: storyRecapUser({ title, seriesName: place?.seriesName ?? null, seriesIndex: place?.seriesIndex ?? null, guide }),
        maxOutputTokens: choice.slot === 'careful' ? MAX_OUTPUT_TOKENS.careful : MAX_OUTPUT_TOKENS.fast,
        userId: user.id,
      });
      const text = cleanRecap(result.text);
      if (result.finish === 'refused' || result.finish === 'filtered' || text.length === 0) {
        throw new UnprocessableEntityException(coded('STORY_RECAP_REFUSED', 'The AI model would not write this recap'));
      }
      const costMicros = result.usage.cost !== undefined ? Math.round(result.usage.cost * 1_000_000) : null;
      const saved = await this.repository.saveRecap({ textKey: source.textKey, guideBuiltAt: source.builtAt, text, model: result.model, costMicros });
      this.logger.log(
        `[story_recap.write] [end] bookId=${bookId} durationMs=${Date.now() - started} words=${text.split(/\s+/).length} costMicros=${costMicros ?? 'unknown'} - recap written`,
      );
      return toRecap(saved, source);
    } catch (error) {
      const failure = this.toHttpError(error);
      this.logger.warn(
        `[story_recap.write] [fail] bookId=${bookId} durationMs=${Date.now() - started} errorClass=${error instanceof Error ? error.name : 'Unknown'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - recap failed`,
      );
      throw failure;
    }
  }

  async webContent(bookId: number, user: RequestUser): Promise<StoryGuideWebContent> {
    await this.books.verifyBookAccess(bookId, user);
    const source = (await this.accessibleSources([bookId], user))[0];
    if (!source) throw new NotFoundException(coded('STORY_GUIDE_WEB_NONE', 'This book has no story guide yet'));
    return { bookId: source.sourceBookId, fileId: source.fileId, guide: await this.guideOf(source, user) };
  }

  /** Earlier books grouped by their place in the series, oldest first, the nearest groups only. */
  private async earlierGroups(place: BookSeriesPlace, bookId: number, user: RequestUser): Promise<BookCard[][]> {
    const current = place.seriesIndex!;
    const groups = new Map<string, BookCard[]>();
    for (let page = 0; page < MAX_SERIES_PAGES; page++) {
      const result = await this.series
        .findBooks(user, place.seriesId, { page, size: SERIES_PAGE_SIZE, sort: 'seriesIndex', order: 'asc' })
        .catch((error: unknown) => {
          if (error instanceof NotFoundException) return null;
          throw error;
        });
      if (!result) break;
      let passed = false;
      for (const card of result.items) {
        if (card.id === bookId) continue;
        if (!isEarlierVolume(card, current)) {
          if (card.seriesIndex !== null && compareSeriesIndices(card.seriesIndex, current) >= 0) passed = true;
          continue;
        }
        const key = String(Number(card.seriesIndex));
        groups.set(key, [...(groups.get(key) ?? []), card]);
      }
      if (passed || (page + 1) * SERIES_PAGE_SIZE >= result.total) break;
    }
    return [...groups.values()].slice(-SERIES_RECAP_MAX_EARLIER);
  }

  /** The books' guide sources that the caller can see: a linked edition in another library may not be. */
  private async accessibleSources(bookIds: readonly number[], user: RequestUser): Promise<GuideSource[]> {
    const sources = await this.repository.guideSources(bookIds);
    const asked = new Set(bookIds);
    const others = [...new Set(sources.filter((source) => !asked.has(source.sourceBookId)).map((source) => source.sourceBookId))];
    const visible = new Set<number>(bookIds);
    await Promise.all(
      others.map(async (id) => {
        try {
          await this.books.verifyBookAccess(id, user);
          visible.add(id);
        } catch (error) {
          if (!(error instanceof NotFoundException)) throw error;
        }
      }),
    );
    return sources.filter((source) => visible.has(source.sourceBookId));
  }

  private describe(group: BookCard[], chosen: ReadonlyMap<number, GuideSource>, recaps: ReadonlyMap<string, StoryRecapRow>): SeriesRecapBook {
    const card = group.find((candidate) => chosen.has(candidate.id)) ?? group[0]!;
    const source = chosen.get(card.id) ?? null;
    const recap = source ? (recaps.get(source.textKey) ?? null) : null;
    return {
      bookId: card.id,
      title: card.title,
      seriesIndex: card.seriesIndex,
      hasGuide: source !== null,
      recap: source && recap ? toRecap(recap, source) : null,
    };
  }

  private async guideOf(source: GuideSource, user: RequestUser): Promise<StoryGuidePayloadV1> {
    const content = await this.guides.content(source.fileId, [1], user);
    if (content.kind !== 'found') throw new NotFoundException(coded('STORY_GUIDE_WEB_NONE', 'This book has no story guide yet'));
    return content.body as StoryGuidePayloadV1;
  }

  /** The careful model writes better prose; the fast one stands in when no careful model is chosen. */
  private async slotChoice(): Promise<AiSlotChoice> {
    try {
      return await this.ai.resolveSlot('careful');
    } catch (error) {
      if (isAiError(error) && error.code === 'slot-empty') return await this.ai.resolveSlot('fast');
      throw error;
    }
  }

  private toHttpError(error: unknown): unknown {
    if (error instanceof HttpException || !isAiError(error)) return error;
    switch (error.code) {
      case 'off':
        return new ForbiddenException(coded('STORY_RECAP_AI_OFF', 'Story guides are turned off in AI settings'));
      case 'slot-empty':
        return new ForbiddenException(coded('STORY_RECAP_NO_MODEL', 'No AI model is chosen in AI settings'));
      case 'budget':
        return new ForbiddenException(coded('STORY_RECAP_BUDGET', "This month's AI budget is used up"));
      case 'cancelled':
        return new GatewayTimeoutException(coded('STORY_RECAP_TIMEOUT', 'The AI model took too long to answer'));
      default:
        return new BadGatewayException(coded('STORY_RECAP_FAILED', `The AI model could not write the recap (${error.code})`));
    }
  }
}
