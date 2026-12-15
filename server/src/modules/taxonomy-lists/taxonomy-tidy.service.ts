import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import type { TaxonomyTidyPage } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AchievementEventsService, BOOK_EVENT_METADATA_CHANGED } from '../achievement/achievement-events.service';
import { AgeGroupsRepository } from '../age-groups/age-groups.repository';
import { BookMetadataLockService } from '../book-metadata-lock/book-metadata-lock.service';
import { FileRenameService } from '../file-write/file-rename.service';
import { FileWriteService } from '../file-write/file-write.service';
import { MetadataService } from '../metadata/metadata.service';
import { MetadataScoreService } from '../metadata-score/metadata-score.service';
import { TaxonomyListsRepository, type TaxonomyTx } from './taxonomy-lists.repository';
import { TaxonomyListsService } from './taxonomy-lists.service';
import { taxonomyKey } from './taxonomy-resolver';
import { planDecision, planTidy, type RestrictedWords, type TidyPlan } from './taxonomy-tidy';

/** Books per tidy page: a few seconds of work, so each request finishes well inside a proxy timeout. */
export const TIDY_PAGE = 200;

/**
 * Fork. Writes the lists' verdict onto books already in the library: the one-press tidy, and a
 * decided waiting word. A book whose change would touch a locked genre or tag field is left as it
 * is, so a word is never taken out of one field without reaching the other.
 */
@Injectable()
export class TaxonomyTidyService {
  private readonly logger = new Logger(TaxonomyTidyService.name);

  constructor(
    private readonly repository: TaxonomyListsRepository,
    private readonly lists: TaxonomyListsService,
    private readonly ageGroups: AgeGroupsRepository,
    private readonly locks: BookMetadataLockService,
    private readonly metadata: MetadataService,
    private readonly scores: MetadataScoreService,
    @Optional() private readonly fileWrites?: FileWriteService,
    @Optional() private readonly fileRenames?: FileRenameService,
    @Optional() private readonly events?: AchievementEventsService,
  ) {}

  /** One page of the tidy, after `afterId`. With `apply` false nothing is saved: it only counts. */
  async tidyPage(afterId: number, apply: boolean, userId: number): Promise<TaxonomyTidyPage> {
    if (!(await this.lists.isEnabled())) throw new BadRequestException('Switch the genre and tag lists on first');
    const startedAt = Date.now();
    const [totalBooks, bookIds] = await Promise.all([this.repository.countBooks(), this.repository.bookIdsAfter(afterId, TIDY_PAGE)]);
    const page: TaxonomyTidyPage = {
      totalBooks,
      scanned: bookIds.length,
      lastId: bookIds.at(-1) ?? afterId,
      done: bookIds.length < TIDY_PAGE,
      booksChanged: 0,
      ageGroupsFilled: 0,
      booksLocked: 0,
      waitingWords: [],
    };
    if (bookIds.length === 0) return page;

    try {
      const [snapshot, restricted, words, ageNow, lockMap] = await Promise.all([
        this.lists.snapshot(),
        this.restricted(),
        this.repository.bookWords(bookIds),
        this.ageGroups.currentFor(bookIds),
        this.locks.getLockedFieldsMap(bookIds),
      ]);
      const waiting = new Set<string>();
      const ageAssignments = new Map<number, number[]>();
      const changed: number[] = [];
      for (const [bookId, current] of words) {
        const plan = planTidy(current, snapshot, restricted);
        for (const entry of plan.waiting) waiting.add(entry.word);
        const outcome = await this.write(bookId, plan, lockMap.get(bookId) ?? [], apply);
        if (outcome === 'changed') {
          page.booksChanged += 1;
          changed.push(bookId);
        }
        if (outcome === 'locked') page.booksLocked += 1;
        if (plan.ageGroupId !== null && !ageNow.has(bookId)) {
          page.ageGroupsFilled += 1;
          ageAssignments.set(plan.ageGroupId, [...(ageAssignments.get(plan.ageGroupId) ?? []), bookId]);
        }
      }
      if (apply) {
        for (const [ageGroupId, ids] of ageAssignments) await this.repository.touchBooks(await this.ageGroups.assignIfUnset(ids, ageGroupId));
        this.afterChange(changed, userId);
        await this.scores.calculateAndSaveMany(changed);
      }
      page.waitingWords = [...waiting].sort((a, b) => a.localeCompare(b));
      if (apply) {
        this.logger.log(
          `[taxonomy_lists.tidy] [end] userId=${userId} afterId=${afterId} lastId=${page.lastId} durationMs=${Date.now() - startedAt} scanned=${page.scanned} changed=${page.booksChanged} ageGroups=${page.ageGroupsFilled} locked=${page.booksLocked} waiting=${waiting.size} - tidy page saved`,
        );
      }
      return page;
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `[taxonomy_lists.tidy] [fail] userId=${userId} afterId=${afterId} apply=${apply} durationMs=${Date.now() - startedAt} errorClass=${err.name} error="${sanitizeLogValue(err.message)}" - tidy page failed`,
      );
      throw error;
    }
  }

  /**
   * A decided waiting word on the books that were waiting on it: the word comes off them and the
   * decision's genres, tags and age group go on. Returns how many books changed.
   */
  async applyDecision(bookIds: readonly number[], wordKey: string, targets: readonly string[], userId: number): Promise<number> {
    const [snapshot, restricted] = await Promise.all([this.lists.snapshot(), this.restricted()]);
    const add = { genres: [] as string[], tags: [] as string[] };
    const ageGroupIds = new Set<number>();
    for (const target of targets) {
      const key = taxonomyKey(target);
      if (snapshot.ageGroups.has(key)) ageGroupIds.add(snapshot.ageGroups.get(key)!);
      else if (snapshot.genres.has(key)) add.genres.push(snapshot.genres.get(key)!);
      else if (snapshot.tags.has(key)) add.tags.push(snapshot.tags.get(key)!);
    }

    const changed = new Set<number>();
    for (let at = 0; at < bookIds.length; at += TIDY_PAGE) {
      const slice = bookIds.slice(at, at + TIDY_PAGE);
      const [words, lockMap] = await Promise.all([this.repository.bookWords(slice), this.locks.getLockedFieldsMap(slice)]);
      for (const bookId of slice) {
        const plan = planDecision(words.get(bookId) ?? { genres: [], tags: [] }, wordKey, add, restricted);
        if ((await this.write(bookId, plan, lockMap.get(bookId) ?? [], true)) === 'changed') changed.add(bookId);
      }
    }
    // A book has one age group, so a decision naming two of them leaves the field for a person to pick.
    if (ageGroupIds.size === 1) {
      const assigned = await this.ageGroups.assignIfUnset(bookIds, [...ageGroupIds][0]);
      for (const bookId of assigned) changed.add(bookId);
      await this.repository.touchBooks(assigned);
    }
    const ids = [...changed];
    this.afterChange(ids, userId);
    await this.scores.calculateAndSaveMany(ids);
    return ids.length;
  }

  private async restricted(): Promise<RestrictedWords> {
    const [genres, tags] = await Promise.all([this.ageGroups.restrictedGenreNames(), this.repository.restrictedTagNames()]);
    return { genres, tags };
  }

  /** The same follow-ups a bulk edit has: live library refresh, and the book files catch up when that is switched on. */
  private afterChange(bookIds: readonly number[], userId: number): void {
    if (bookIds.length === 0) return;
    this.events?.emit(BOOK_EVENT_METADATA_CHANGED, { userId, bookIds: [...bookIds] });
    for (const bookId of bookIds) {
      this.fileWrites?.scheduleWrite(bookId, 'auto', userId);
      this.fileRenames?.scheduleRename(bookId, userId);
    }
  }

  /** One book's genres, tags and waiting words, saved together or not at all. */
  private async write(bookId: number, plan: TidyPlan, locked: readonly string[], apply: boolean): Promise<'changed' | 'locked' | 'same'> {
    const blocked = (plan.genresChanged && locked.includes('genres')) || (plan.tagsChanged && locked.includes('tags'));
    const changes = !blocked && (plan.genresChanged || plan.tagsChanged);
    if (apply && (changes || plan.waiting.length > 0)) {
      await this.repository.transaction(async (tx: TaxonomyTx) => {
        // The lists already decided these words, so the allowed-genre filter must not drop the ones left waiting.
        if (changes && plan.genresChanged) await this.metadata.replaceGenres(bookId, plan.genres, { skipGenrePolicy: true, executor: tx });
        if (changes && plan.tagsChanged) await this.metadata.replaceTags(bookId, plan.tags, { executor: tx });
        await this.repository.recordWaiting(bookId, plan.waiting, tx);
        if (changes) await this.repository.touchBooks([bookId], tx);
      });
    }
    if (blocked) return 'locked';
    return changes ? 'changed' : 'same';
  }
}
