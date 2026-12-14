import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { TaxonomyTidyPage } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AgeGroupsRepository } from '../age-groups/age-groups.repository';
import { BookMetadataLockService } from '../book-metadata-lock/book-metadata-lock.service';
import { MetadataService } from '../metadata/metadata.service';
import { TaxonomyListsRepository } from './taxonomy-lists.repository';
import { TaxonomyListsService } from './taxonomy-lists.service';
import { taxonomyKey } from './taxonomy-resolver';
import { planDecision, planTidy, type TidyPlan } from './taxonomy-tidy';

/** Books per tidy page: a few seconds of work, so each request finishes well inside a proxy timeout. */
export const TIDY_PAGE = 200;

/**
 * Fork. Writes the lists' verdict onto books already in the library: the one-press tidy, and a
 * decided waiting word. Locked genre and tag fields are left as they are.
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
        this.ageGroups.restrictedGenreNames(),
        this.repository.bookWords(bookIds),
        this.ageGroups.currentFor(bookIds),
        this.locks.getLockedFieldsMap(bookIds),
      ]);
      const waiting = new Set<string>();
      const ageAssignments = new Map<number, number[]>();
      const touched: number[] = [];
      for (const [bookId, current] of words) {
        const plan = planTidy(current, snapshot, restricted);
        for (const entry of plan.waiting) waiting.add(entry.word);
        const locked = lockMap.get(bookId) ?? [];
        const { wrote, blocked } = await this.write(bookId, plan, locked, apply);
        if (wrote) {
          page.booksChanged += 1;
          touched.push(bookId);
        }
        if (blocked) page.booksLocked += 1;
        if (apply) await this.repository.recordWaiting(bookId, plan.waiting);
        if (plan.ageGroupId !== null && !ageNow.has(bookId)) {
          page.ageGroupsFilled += 1;
          ageAssignments.set(plan.ageGroupId, [...(ageAssignments.get(plan.ageGroupId) ?? []), bookId]);
        }
      }
      if (apply) {
        for (const [ageGroupId, ids] of ageAssignments) await this.ageGroups.assignIfUnset(ids, ageGroupId);
        await this.repository.touchBooks(touched);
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
  async applyDecision(bookIds: readonly number[], wordKey: string, targets: readonly string[]): Promise<number> {
    const snapshot = await this.lists.snapshot();
    const add = { genres: [] as string[], tags: [] as string[] };
    let ageGroupId: number | null = null;
    for (const target of targets) {
      const key = taxonomyKey(target);
      if (snapshot.ageGroups.has(key)) ageGroupId = snapshot.ageGroups.get(key)!;
      else if (snapshot.genres.has(key)) add.genres.push(snapshot.genres.get(key)!);
      else if (snapshot.tags.has(key)) add.tags.push(snapshot.tags.get(key)!);
    }

    const changed = new Set<number>();
    for (let at = 0; at < bookIds.length; at += TIDY_PAGE) {
      const slice = bookIds.slice(at, at + TIDY_PAGE);
      const [words, lockMap] = await Promise.all([this.repository.bookWords(slice), this.locks.getLockedFieldsMap(slice)]);
      for (const bookId of slice) {
        const plan = planDecision(words.get(bookId) ?? { genres: [], tags: [] }, wordKey, add);
        if ((await this.write(bookId, plan, lockMap.get(bookId) ?? [], true)).wrote) changed.add(bookId);
      }
    }
    if (ageGroupId !== null) for (const bookId of await this.ageGroups.assignIfUnset(bookIds, ageGroupId)) changed.add(bookId);
    await this.repository.touchBooks([...changed]);
    return changed.size;
  }

  private async write(bookId: number, plan: TidyPlan, locked: readonly string[], apply: boolean): Promise<{ wrote: boolean; blocked: boolean }> {
    const genres = plan.genresChanged && !locked.includes('genres');
    const tags = plan.tagsChanged && !locked.includes('tags');
    const blocked = (plan.genresChanged && !genres) || (plan.tagsChanged && !tags);
    if (apply) {
      // The lists already decided these words, so the allowed-genre filter must not drop the ones left waiting.
      if (genres) await this.metadata.replaceGenres(bookId, plan.genres, { skipGenrePolicy: true });
      if (tags) await this.metadata.replaceTags(bookId, plan.tags);
    }
    return { wrote: genres || tags, blocked };
  }
}
