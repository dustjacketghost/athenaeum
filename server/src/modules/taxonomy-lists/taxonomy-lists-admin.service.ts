import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  TaxonomyDecisionResult,
  TaxonomyListKind,
  TaxonomyListsOverview,
  TaxonomyTranslation,
  TaxonomyTranslationAction,
  TaxonomyWaitingBook,
  TaxonomyListWord,
  TaxonomyWaitingDecision,
  TaxonomyWaitingList,
} from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { TaxonomyListWordRow, TaxonomyTranslationRow } from '../../db/schema';
import { AgeGroupsRepository } from '../age-groups/age-groups.repository';
import { BookService } from '../book/book.service';
import { BulkEditFieldsDto } from '../book/dto/bulk-edit-metadata.dto';
import { TaxonomyListsRepository } from './taxonomy-lists.repository';
import { TaxonomyListsService } from './taxonomy-lists.service';
import { taxonomyKey } from './taxonomy-resolver';

/** Books per bulk edit when a decision is applied to the books waiting on a word. */
const APPLY_BATCH = 500;
const WAITING_PAGE = 300;
const WAITING_BOOKS_PAGE = 100;

function toWord(row: TaxonomyListWordRow): TaxonomyListWord {
  return { id: row.id, name: row.name, kind: row.kind as TaxonomyListKind };
}

function toTranslation(row: TaxonomyTranslationRow): TaxonomyTranslation {
  return { id: row.id, word: row.word, action: row.action as TaxonomyTranslationAction, targets: row.targets };
}

function cleanWord(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new BadRequestException('A word cannot be empty');
  return name;
}

function errorFields(error: unknown): string {
  return `errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
}

/** Fork. Editing the genre and tag lists and the translations, and deciding words that wait. */
@Injectable()
export class TaxonomyListsAdminService {
  private readonly logger = new Logger(TaxonomyListsAdminService.name);

  constructor(
    private readonly repository: TaxonomyListsRepository,
    private readonly lists: TaxonomyListsService,
    private readonly ageGroups: AgeGroupsRepository,
    private readonly books: BookService,
  ) {}

  async overview(): Promise<TaxonomyListsOverview> {
    const [enabled, words, translations, groups] = await Promise.all([
      this.lists.isEnabled(),
      this.repository.words(),
      this.repository.translations(),
      this.ageGroups.list(),
    ]);
    return { enabled, words: words.map(toWord), translations: translations.map(toTranslation), ageGroups: groups.map((group) => group.name) };
  }

  async setEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
    await this.lists.setEnabled(enabled);
    this.lists.invalidate();
    this.logger.log(`[taxonomy_lists.enable] [end] enabled=${enabled} - genre and tag lists switched`);
    return { enabled };
  }

  async addWord(rawName: string, kind: TaxonomyListKind): Promise<TaxonomyListWord> {
    const name = cleanWord(rawName);
    await this.assertNewListWord(name);
    const row = await this.repository.addWord(name, kind);
    this.lists.invalidate();
    return toWord(row);
  }

  async updateWord(id: number, changes: { name?: string; kind?: TaxonomyListKind }): Promise<TaxonomyListWord> {
    const existing = await this.repository.findWord(id);
    if (!existing) throw new NotFoundException('Word not found');
    const values: { name?: string; kind?: string } = {};
    if (changes.name !== undefined) {
      values.name = cleanWord(changes.name);
      if (taxonomyKey(values.name) !== taxonomyKey(existing.name)) await this.assertNewListWord(values.name, id);
    }
    if (changes.kind !== undefined) values.kind = changes.kind;
    const row = Object.keys(values).length > 0 ? await this.repository.updateWord(id, values, existing.name) : existing;
    if (!row) throw new NotFoundException('Word not found');
    this.lists.invalidate();
    return toWord(row);
  }

  async deleteWord(id: number): Promise<void> {
    if (!(await this.repository.deleteWord(id))) throw new NotFoundException('Word not found');
    this.lists.invalidate();
  }

  async saveTranslation(rawWord: string, action: TaxonomyTranslationAction, rawTargets: string[]): Promise<TaxonomyTranslation> {
    const word = cleanWord(rawWord);
    if (await this.isListWord(word)) throw new BadRequestException('That word is already on a list');
    const targets = action === 'drop' ? [] : await this.checkedTargets(rawTargets);
    const row = await this.repository.saveTranslation(word, action, targets);
    this.lists.invalidate();
    return toTranslation(row);
  }

  async deleteTranslation(id: number): Promise<void> {
    if (!(await this.repository.deleteTranslation(id))) throw new NotFoundException('Translation not found');
    this.lists.invalidate();
  }

  async waiting(user: RequestUser): Promise<TaxonomyWaitingList> {
    assertSuperuser(user);
    return this.repository.waitingSummary(WAITING_PAGE);
  }

  async waitingBooks(wordKey: string, user: RequestUser): Promise<TaxonomyWaitingBook[]> {
    assertSuperuser(user);
    return this.repository.waitingBooks(taxonomyKey(wordKey), WAITING_BOOKS_PAGE);
  }

  /**
   * Decides a waiting word once: it joins a list, is translated, or is left out, and the books that
   * were waiting on it get the result. "skip" only takes the named books off the waiting list.
   */
  async decide(rawWordKey: string, decision: TaxonomyWaitingDecision, user: RequestUser): Promise<TaxonomyDecisionResult> {
    assertSuperuser(user);
    const wordKey = taxonomyKey(rawWordKey);
    const startedAt = Date.now();
    this.logger.log(`[taxonomy_lists.decide] [start] userId=${user.id} action=${decision.action} - deciding a waiting word`);
    try {
      if (decision.action === 'skip') {
        const cleared = await this.repository.clearWaiting(wordKey, decision.bookIds);
        return { booksUpdated: 0, cleared };
      }
      const bookIds = await this.repository.waitingBookIds(wordKey);
      if (bookIds.length === 0) throw new NotFoundException('Nothing is waiting on that word');
      const word = (await this.repository.waitingWord(wordKey)) ?? wordKey;
      const existing = await this.repository.findTranslationByWord(word);

      let targets: string[] = [];
      if (decision.action === 'genre' || decision.action === 'tag') {
        const listed = await this.listKindOf(word);
        if (listed === null) await this.repository.addWord(word, decision.action);
        else if (listed !== decision.action)
          throw new ConflictException(`That word is already on the ${listed === 'age' ? 'age group' : listed} list`);
        targets = [word];
      } else if (decision.action === 'same') {
        targets = await this.checkedTargets(decision.targets);
        if (existing?.action !== 'pick') await this.repository.saveTranslation(word, 'same', targets);
      } else if (existing?.action !== 'pick') {
        await this.repository.saveTranslation(word, 'drop', []);
      }
      this.lists.invalidate();

      const booksUpdated = targets.length > 0 ? await this.applyToBooks(bookIds, targets, user) : 0;
      const cleared = await this.repository.clearWaiting(wordKey, bookIds);
      this.logger.log(
        `[taxonomy_lists.decide] [end] userId=${user.id} action=${decision.action} durationMs=${Date.now() - startedAt} books=${bookIds.length} updated=${booksUpdated} cleared=${cleared} - waiting word decided`,
      );
      return { booksUpdated, cleared };
    } catch (error) {
      this.logger.error(
        `[taxonomy_lists.decide] [fail] userId=${user.id} action=${decision.action} durationMs=${Date.now() - startedAt} ${errorFields(error)} - deciding a waiting word failed`,
      );
      throw error;
    }
  }

  /** Adds the decided words to the waiting books: genres and tags through the bulk editor, so locks hold. */
  private async applyToBooks(bookIds: number[], targets: string[], user: RequestUser): Promise<number> {
    const snapshot = await this.lists.snapshot();
    const genres: string[] = [];
    const tags: string[] = [];
    let ageGroupId: number | null = null;
    for (const target of targets) {
      const key = taxonomyKey(target);
      if (snapshot.ageGroups.has(key)) ageGroupId = snapshot.ageGroups.get(key)!;
      else if (snapshot.genres.has(key)) genres.push(snapshot.genres.get(key)!);
      else if (snapshot.tags.has(key)) tags.push(snapshot.tags.get(key)!);
    }
    let updated = 0;
    if (genres.length > 0 || tags.length > 0) {
      for (let at = 0; at < bookIds.length; at += APPLY_BATCH) {
        const fields = Object.assign(new BulkEditFieldsDto(), {
          ...(genres.length > 0 ? { genres: { mode: 'add' as const, values: genres } } : {}),
          ...(tags.length > 0 ? { tags: { mode: 'add' as const, values: tags } } : {}),
        });
        const result = await this.books.bulkEditMetadata(bookIds.slice(at, at + APPLY_BATCH), fields, user);
        updated += result.updatedBooks;
      }
    }
    if (ageGroupId !== null) updated = Math.max(updated, (await this.ageGroups.assignIfUnset(bookIds, ageGroupId)).length);
    return updated;
  }

  private async isListWord(name: string): Promise<boolean> {
    const snapshot = await this.lists.snapshot();
    const key = taxonomyKey(name);
    return snapshot.genres.has(key) || snapshot.tags.has(key) || snapshot.ageGroups.has(key);
  }

  private async listKindOf(name: string): Promise<'genre' | 'tag' | 'age' | null> {
    const snapshot = await this.lists.snapshot();
    const key = taxonomyKey(name);
    if (snapshot.genres.has(key)) return 'genre';
    if (snapshot.tags.has(key)) return 'tag';
    return snapshot.ageGroups.has(key) ? 'age' : null;
  }

  private async assertNewListWord(name: string, exceptId?: number): Promise<void> {
    if (await this.repository.findWordByName(name, exceptId)) throw new ConflictException('That word is already on a list');
    const snapshot = await this.lists.snapshot();
    if (snapshot.ageGroups.has(taxonomyKey(name))) throw new ConflictException('That word is an age group');
  }

  /** Translation targets in their list spelling. Every one must be a list word or an age group. */
  private async checkedTargets(rawTargets: string[] | undefined): Promise<string[]> {
    const snapshot = await this.lists.snapshot();
    const ageNames = new Map((await this.ageGroups.list()).map((group) => [taxonomyKey(group.name), group.name]));
    const targets: string[] = [];
    for (const raw of rawTargets ?? []) {
      const key = taxonomyKey(raw);
      const name = snapshot.genres.get(key) ?? snapshot.tags.get(key) ?? ageNames.get(key);
      if (!name) throw new BadRequestException(`"${raw.trim()}" is not on a list`);
      if (!targets.includes(name)) targets.push(name);
    }
    if (targets.length === 0) throw new BadRequestException('Choose at least one word');
    return targets;
  }
}

/** The waiting queue spans every library, so only a superuser, who can see and edit them all, works it. */
function assertSuperuser(user: RequestUser): void {
  if (!user.isSuperuser) throw new ForbiddenException('Only a superuser can work through the waiting words');
}
