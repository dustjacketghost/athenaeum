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

    const changed: number[] = [];
    try {
      const [snapshot, restricted, words, ageNow, lockMap] = await Promise.all([
        this.lists.snapshot(),
        this.restricted(),
        this.repository.bookWords(bookIds),
        this.ageGroups.currentFor(bookIds),
        this.locks.getLockedFieldsMap(bookIds),
      ]);
      const waiting = new Set<string>();
      for (const [bookId, current] of words) {
        const plan = planTidy(current, snapshot, restricted);
        for (const entry of plan.waiting) waiting.add(entry.word);
        const ageGroupId = ageNow.has(bookId) ? null : plan.ageGroupId;
        const outcome = await this.write(bookId, { ...plan, ageGroupId }, lockMap.get(bookId) ?? [], apply);
        if (outcome.changed) page.booksChanged += 1;
        if (outcome.changed || outcome.ageGroupSet) changed.push(bookId);
        if (outcome.locked) page.booksLocked += 1;
        if (outcome.ageGroupSet) page.ageGroupsFilled += 1;
      }
      if (apply) await this.settle(changed, userId);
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
        `[taxonomy_lists.tidy] [fail] userId=${userId} afterId=${afterId} apply=${apply} durationMs=${Date.now() - startedAt} saved=${changed.length} errorClass=${err.name} error="${sanitizeLogValue(err.message)}" - tidy page failed`,
      );
      if (apply) await this.settleAfterFailure(changed, userId);
      throw error;
    }
  }

  /**
   * A decided waiting word on the books that were waiting on it: the word comes off them and the
   * decision's genres, tags and age group go on. Books a lock held back keep waiting.
   */
  async applyDecision(
    bookIds: readonly number[],
    wordKey: string,
    targets: readonly string[],
    userId: number,
  ): Promise<{ changed: number; blocked: number[] }> {
    const [snapshot, restricted] = await Promise.all([this.lists.snapshot(), this.restricted()]);
    const add = { genres: [] as string[], tags: [] as string[] };
    const ageGroupIds = new Set<number>();
    for (const target of targets) {
      const key = taxonomyKey(target);
      if (snapshot.ageGroups.has(key)) ageGroupIds.add(snapshot.ageGroups.get(key)!);
      else if (snapshot.genres.has(key)) add.genres.push(snapshot.genres.get(key)!);
      else if (snapshot.tags.has(key)) add.tags.push(snapshot.tags.get(key)!);
    }
    // A book has one age group, so a decision naming two of them leaves the field for a person to pick.
    const decidedAge = ageGroupIds.size === 1 ? [...ageGroupIds][0] : null;

    const changed: number[] = [];
    const blocked: number[] = [];
    try {
      for (let at = 0; at < bookIds.length; at += TIDY_PAGE) {
        const slice = bookIds.slice(at, at + TIDY_PAGE);
        const [words, lockMap, ageNow] = await Promise.all([
          this.repository.bookWords(slice),
          this.locks.getLockedFieldsMap(slice),
          decidedAge === null ? Promise.resolve(new Map<number, number>()) : this.ageGroups.currentFor(slice),
        ]);
        for (const bookId of slice) {
          const plan = planDecision(words.get(bookId) ?? { genres: [], tags: [] }, wordKey, add, restricted);
          const ageGroupId = ageNow.has(bookId) ? null : decidedAge;
          const outcome = await this.write(bookId, { ...plan, ageGroupId }, lockMap.get(bookId) ?? [], true);
          if (outcome.locked) blocked.push(bookId);
          else if (outcome.changed || outcome.ageGroupSet) changed.push(bookId);
        }
      }
    } catch (error) {
      await this.settleAfterFailure(changed, userId);
      throw error;
    }
    await this.settle(changed, userId);
    return { changed: changed.length, blocked };
  }

  private async restricted(): Promise<RestrictedWords> {
    const [genres, tags] = await Promise.all([this.ageGroups.restrictedGenreNames(), this.repository.restrictedTagNames()]);
    return { genres, tags };
  }

  private async settle(bookIds: readonly number[], userId: number): Promise<void> {
    this.afterChange(bookIds, userId);
    await this.scores.calculateAndSaveMany([...bookIds]);
  }

  /** Books saved before a later one failed are already changed, so their follow-ups still run; the first error is the one reported. */
  private async settleAfterFailure(bookIds: readonly number[], userId: number): Promise<void> {
    try {
      await this.settle(bookIds, userId);
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `[taxonomy_lists.follow_up] [fail] userId=${userId} books=${bookIds.length} errorClass=${err.name} error="${sanitizeLogValue(err.message)}" - follow-ups after a failed tidy failed`,
      );
    }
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

  /** One book's genres, tags, waiting words and age group, saved together or not at all. */
  private async write(
    bookId: number,
    plan: TidyPlan,
    locked: readonly string[],
    apply: boolean,
  ): Promise<{ changed: boolean; locked: boolean; ageGroupSet: boolean }> {
    const blocked = (plan.genresChanged && locked.includes('genres')) || (plan.tagsChanged && locked.includes('tags'));
    if (blocked) {
      // The book keeps its labels, but its unknown words still belong in the queue.
      if (apply && plan.waiting.length > 0) await this.repository.recordWaiting(bookId, plan.waiting);
      return { changed: false, locked: true, ageGroupSet: false };
    }
    const changes = plan.genresChanged || plan.tagsChanged;
    let ageGroupSet = plan.ageGroupId !== null && !apply;
    if (apply && (changes || plan.waiting.length > 0 || plan.ageGroupId !== null)) {
      await this.repository.transaction(async (tx: TaxonomyTx) => {
        // The lists already decided these words, so the allowed-genre filter must not drop the ones left waiting.
        if (plan.genresChanged) await this.metadata.replaceGenres(bookId, plan.genres, { skipGenrePolicy: true, executor: tx });
        if (plan.tagsChanged) await this.metadata.replaceTags(bookId, plan.tags, { executor: tx });
        await this.repository.recordWaiting(bookId, plan.waiting, tx);
        if (plan.ageGroupId !== null) ageGroupSet = (await this.ageGroups.assignIfUnset([bookId], plan.ageGroupId, tx)).length > 0;
        if (changes || ageGroupSet) await this.repository.touchBooks([bookId], tx);
      });
    }
    return { changed: changes, locked: false, ageGroupSet };
  }
}
