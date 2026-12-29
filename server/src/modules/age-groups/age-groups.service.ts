import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import type {
  AgeGroup,
  AgeGroupFromGenresPreview,
  AgeGroupFromGenresResult,
  BulkSetAgeGroupResult,
  ContentFilterRules,
  UserAgeGroupLimit,
} from '@bookorbit/types';

import { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { BulkSelectionDto } from '../../common/dto/bulk-selection.dto';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { AgeGroupRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { BulkEditFieldsDto } from '../book/dto/bulk-edit-metadata.dto';
import { MetadataScoreService } from '../metadata-score/metadata-score.service';
import { AgeGroupsRepository, type GenreAgeGroupMatch } from './age-groups.repository';

/** The list a new server starts with. */
export const DEFAULT_AGE_GROUPS = [
  { name: 'Middle Grade', ages: 'Ages 8 to 12', icon: 'tabler:lego-filled' },
  { name: 'Young Adult', ages: 'Ages 12 to 18', icon: 'tabler:device-gamepad-2-filled' },
  { name: 'New Adult', ages: 'Ages 18 to 25', icon: 'iconaut:cocktail-solid' },
  { name: 'Adult', ages: 'Ages 18 and up', icon: 'lucide-extended:coffee-filled' },
] as const;

/** Books per bulk genre edit when moving genres into age groups. */
const GENRE_EDIT_BATCH = 500;
/** Matches the 200-id cap on the order and limit DTOs, so every group can still be listed there. */
const MAX_AGE_GROUPS = 200;

function toAgeGroup(row: AgeGroupRow, bookCount?: number): AgeGroup {
  return {
    id: row.id,
    name: row.name,
    ages: row.ages,
    icon: row.icon,
    position: row.position,
    ...(bookCount === undefined ? {} : { bookCount }),
  };
}

function errorFields(error: unknown): string {
  return `errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
}

/** Superusers see every book; everyone else only what their content filters allow. */
function contentFiltersOf(user: RequestUser): ContentFilterRules | null {
  return user.isSuperuser ? null : (user.contentFilters ?? null);
}

/**
 * Fork. Who books are written for. A book has at most one age group. People an administrator limited
 * have the hidden age groups taken out by their content filters (`hiddenAgeGroupIds`), not here.
 */
@Injectable()
export class AgeGroupsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgeGroupsService.name);

  constructor(
    private readonly repository: AgeGroupsRepository,
    private readonly books: BookService,
    private readonly bookChanges: BookChangesService,
    private readonly scores: MetadataScoreService,
  ) {}

  /** Fills the list on a server that has none yet. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      if (!(await this.repository.isEmpty())) return;
      await this.repository.insertMany(DEFAULT_AGE_GROUPS.map((group, position) => ({ ...group, position })));
      this.logger.log(`[age_groups.seed] [end] count=${DEFAULT_AGE_GROUPS.length} - default age groups added`);
    } catch (error) {
      this.logger.warn(`[age_groups.seed] [fail] ${errorFields(error)} - default age groups not added`);
    }
  }

  async list(withCounts = false): Promise<AgeGroup[]> {
    const [rows, counts] = await Promise.all([this.repository.list(), withCounts ? this.repository.bookCounts() : Promise.resolve(null)]);
    return rows.map((row) => toAgeGroup(row, counts ? (counts.get(row.id) ?? 0) : undefined));
  }

  async create(name: string, ages: string | null, icon: string | null): Promise<AgeGroup> {
    const clean = this.cleanName(name);
    if ((await this.repository.total()) >= MAX_AGE_GROUPS) {
      throw new BadRequestException(`There can be at most ${MAX_AGE_GROUPS} age groups`);
    }
    if (await this.repository.findByName(clean)) throw new ConflictException('An age group with that name already exists');
    const row = await this.repository.create({ name: clean, ages: ages?.trim() || null, icon: icon || null });
    this.logger.log(`[age_groups.create] [end] ageGroupId=${row.id} - age group added`);
    return toAgeGroup(row, 0);
  }

  async update(id: number, changes: { name?: string; ages?: string | null; icon?: string | null }): Promise<AgeGroup> {
    const values: Partial<Pick<AgeGroupRow, 'name' | 'ages' | 'icon'>> = {};
    if (changes.name !== undefined) {
      values.name = this.cleanName(changes.name);
      if (await this.repository.findByName(values.name, id)) throw new ConflictException('An age group with that name already exists');
    }
    if (changes.ages !== undefined) values.ages = changes.ages?.trim() || null;
    if (changes.icon !== undefined) values.icon = changes.icon || null;
    const row = Object.keys(values).length > 0 ? await this.repository.update(id, values) : await this.repository.find(id);
    if (!row) throw new NotFoundException('Age group not found');
    this.bookChanges.notify({ everyone: true });
    return toAgeGroup(row);
  }

  async remove(id: number): Promise<void> {
    const hiddenFrom = await this.repository.limitsHiding(id);
    if (hiddenFrom > 0) {
      throw new ConflictException(
        `This age group is hidden from ${hiddenFrom} ${hiddenFrom === 1 ? 'person' : 'people'}. Change their age group limits first.`,
      );
    }
    const bookIds = await this.repository.bookIdsWith(id);
    if (!(await this.repository.remove(id))) throw new NotFoundException('Age group not found');
    this.bookChanges.notify({ everyone: true });
    await this.rescore(bookIds);
    this.logger.log(`[age_groups.delete] [end] ageGroupId=${id} - age group deleted`);
  }

  async reorder(ids: number[]): Promise<AgeGroup[]> {
    const current = await this.repository.list();
    const known = new Set(current.map((row) => row.id));
    if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      throw new BadRequestException('The new order must list every age group once');
    }
    await this.repository.reorder(ids);
    return this.list(true);
  }

  async setForBook(bookId: number, ageGroupId: number | null, user: RequestUser): Promise<{ ageGroupId: number | null }> {
    await this.books.verifyBookAccess(bookId, user, 'editor');
    await this.assertExists(ageGroupId);
    const changed = await this.repository.setForBooks([bookId], ageGroupId);
    await this.rescore(changed);
    this.logger.log(
      `[age_groups.set_book] [end] bookId=${bookId} userId=${user.id} ageGroupId=${ageGroupId ?? 'none'} changed=${changed.length} - book age group set`,
    );
    return { ageGroupId };
  }

  /**
   * The age group picked in the Book Dock, given to the book the file was filed as. A file joining a
   * book that already has one leaves it. A group deleted since it was picked is skipped.
   */
  async setFromBookDock(bookId: number, ageGroupId: number, onlyIfUnset: boolean): Promise<void> {
    if (!(await this.repository.find(ageGroupId))) return;
    const changed = onlyIfUnset ? await this.repository.assignIfUnset([bookId], ageGroupId) : await this.repository.setForBooks([bookId], ageGroupId);
    await this.rescore(changed);
  }

  /** The same age group for every selected book the person can edit. */
  async setMany(selection: BulkSelectionDto, ageGroupId: number | null, user: RequestUser): Promise<BulkSetAgeGroupResult> {
    const startedAt = Date.now();
    await this.assertExists(ageGroupId);
    const bookIds = await this.books.resolveSelectionToIds(selection, user, 'editor');
    const visible = await this.repository.visibleIds(bookIds, contentFiltersOf(user));
    if (bookIds.some((bookId) => !visible.has(bookId))) throw new NotFoundException('One or more books were not found');
    this.logger.log(
      `[age_groups.bulk_set] [start] userId=${user.id} books=${bookIds.length} ageGroupId=${ageGroupId ?? 'none'} - bulk age group change started`,
    );
    try {
      const changed = await this.repository.setForBooks(bookIds, ageGroupId);
      await this.rescore(changed);
      this.logger.log(
        `[age_groups.bulk_set] [end] userId=${user.id} books=${bookIds.length} ageGroupId=${ageGroupId ?? 'none'} durationMs=${Date.now() - startedAt} changed=${changed.length} - bulk age group change completed`,
      );
      return { changed: changed.length };
    } catch (error) {
      this.logger.error(
        `[age_groups.bulk_set] [fail] userId=${user.id} books=${bookIds.length} ageGroupId=${ageGroupId ?? 'none'} durationMs=${Date.now() - startedAt} ${errorFields(error)} - bulk age group change failed`,
      );
      throw error;
    }
  }

  /** What moving genres named like age groups into the age group field would do. */
  async previewFromGenres(user: RequestUser): Promise<AgeGroupFromGenresPreview> {
    this.assertSuperuser(user);
    const [groups, matches, restricted] = await Promise.all([
      this.repository.list(),
      this.repository.genreMatches(),
      this.repository.restrictedGenreNames(),
    ]);
    const plan = planFromGenres(matches, restricted);
    return {
      groups: groups.map((group) => ({ ageGroupId: group.id, name: group.name, books: plan.assign.get(group.id)?.length ?? 0 })),
      conflicts: plan.conflicts,
      alreadySet: plan.alreadySet,
      genreCleanup: plan.genreRemovals.reduce((total, removal) => total + removal.bookIds.length, 0),
      keptGenres: plan.keptGenres,
    };
  }

  /**
   * Gives each book whose genres name exactly one age group that age group, and with `removeGenres`
   * takes that genre off it. A book that already has a different age group keeps it, and one whose
   * genres name several is left for a person to pick.
   */
  async moveFromGenres(removeGenres: boolean, user: RequestUser): Promise<AgeGroupFromGenresResult> {
    this.assertSuperuser(user);
    const startedAt = Date.now();
    this.logger.log(`[age_groups.from_genres] [start] userId=${user.id} removeGenres=${removeGenres} - moving genres into age groups`);
    try {
      const [matches, restricted] = await Promise.all([this.repository.genreMatches(), this.repository.restrictedGenreNames()]);
      const plan = planFromGenres(matches, restricted);
      let assigned = 0;
      for (const [ageGroupId, bookIds] of plan.assign) {
        const changed = await this.repository.assignIfUnset(bookIds, ageGroupId);
        assigned += changed.length;
        await this.rescore(changed);
      }
      let genresRemoved = 0;
      if (removeGenres) {
        for (const { ageGroupId, bookIds, genreNames } of plan.genreRemovals) {
          for (let at = 0; at < bookIds.length; at += GENRE_EDIT_BATCH) {
            const slice = bookIds.slice(at, at + GENRE_EDIT_BATCH);
            const current = await this.repository.currentFor(slice);
            const stillMatching = slice.filter((bookId) => current.get(bookId) === ageGroupId);
            if (stillMatching.length === 0) continue;
            const fields = Object.assign(new BulkEditFieldsDto(), { genres: { mode: 'remove' as const, values: genreNames } });
            const result = await this.books.bulkEditMetadata(stillMatching, fields, user);
            genresRemoved += result.fields.genres?.updated ?? 0;
          }
        }
      }
      this.logger.log(
        `[age_groups.from_genres] [end] userId=${user.id} removeGenres=${removeGenres} durationMs=${Date.now() - startedAt} assigned=${assigned} genresRemoved=${genresRemoved} conflicts=${plan.conflicts} alreadySet=${plan.alreadySet} - genres moved into age groups`,
      );
      return { assigned, genresRemoved, conflicts: plan.conflicts, alreadySet: plan.alreadySet };
    } catch (error) {
      this.logger.error(
        `[age_groups.from_genres] [fail] userId=${user.id} removeGenres=${removeGenres} durationMs=${Date.now() - startedAt} ${errorFields(error)} - moving genres into age groups failed`,
      );
      throw error;
    }
  }

  /** The age group is part of the metadata score. A failed score leaves the saved age group in place; Recalculate all repairs it. */
  private async rescore(bookIds: readonly number[]): Promise<void> {
    if (bookIds.length === 0) return;
    try {
      await this.scores.calculateAndSaveMany([...bookIds]);
    } catch (error) {
      this.logger.warn(
        `[age_groups.rescore] [fail] books=${bookIds.length} ${errorFields(error)} - metadata scores not updated after age group change`,
      );
    }
  }

  async limitFor(userId: number): Promise<UserAgeGroupLimit> {
    const holder = await this.repository.findUser(userId);
    if (!holder) throw new NotFoundException('User not found');
    const row = await this.repository.findLimit(userId);
    return { hiddenAgeGroupIds: row?.hiddenAgeGroupIds ?? [], hideUnassigned: row?.hideUnassigned ?? false, exempt: holder.isSuperuser };
  }

  async setLimit(actor: RequestUser, userId: number, hiddenAgeGroupIds: number[], hideUnassigned: boolean): Promise<UserAgeGroupLimit> {
    const holder = await this.repository.findUser(userId);
    if (!holder) throw new NotFoundException('User not found');
    if (holder.isSuperuser && !actor.isSuperuser) throw new ForbiddenException('Only a superuser can change a superuser');
    const known = new Set((await this.repository.list()).map((row) => row.id));
    const hidden = [...new Set(hiddenAgeGroupIds)].filter((id) => known.has(id)).sort((a, b) => a - b);
    const row = await this.repository.saveLimit(userId, hidden, hideUnassigned);
    this.bookChanges.notify({ userId });
    this.logger.log(
      `[age_groups.set_limit] [end] userId=${userId} actorId=${actor.id} hidden=${hidden.length} hideUnassigned=${hideUnassigned} - age group limit saved`,
    );
    return { hiddenAgeGroupIds: row?.hiddenAgeGroupIds ?? [], hideUnassigned: row?.hideUnassigned ?? false, exempt: holder.isSuperuser };
  }

  private cleanName(name: string): string {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) throw new BadRequestException('An age group needs a name');
    return clean;
  }

  private async assertExists(ageGroupId: number | null): Promise<void> {
    if (ageGroupId !== null && !(await this.repository.find(ageGroupId))) throw new NotFoundException('Age group not found');
  }

  private assertSuperuser(user: RequestUser): void {
    if (!user.isSuperuser) throw new ForbiddenException('Only a superuser can move genres into age groups');
  }
}

export interface FromGenresPlan {
  /** Age group id to the books that should get it. */
  assign: Map<number, number[]>;
  /** Books to take genres off, grouped by their age group and the genre names to remove. */
  genreRemovals: { ageGroupId: number; bookIds: number[]; genreNames: string[] }[];
  conflicts: number;
  alreadySet: number;
  /** Genre names left on books because a person's genre restrictions use them. */
  keptGenres: string[];
}

/** Fork. Decides, from the books' genres, which book gets which age group. */
export function planFromGenres(matches: readonly GenreAgeGroupMatch[], restrictedGenres: ReadonlySet<string> = new Set()): FromGenresPlan {
  const assign = new Map<number, number[]>();
  const removals = new Map<string, { ageGroupId: number; bookIds: number[]; genreNames: string[] }>();
  const kept = new Set<string>();
  let conflicts = 0;
  let alreadySet = 0;
  for (const match of matches) {
    if (match.ageGroupIds.length !== 1) {
      conflicts += 1;
      continue;
    }
    const [ageGroupId] = match.ageGroupIds;
    if (match.currentAgeGroupId !== null && match.currentAgeGroupId !== ageGroupId) {
      alreadySet += 1;
      continue;
    }
    if (match.currentAgeGroupId === null) {
      const list = assign.get(ageGroupId) ?? [];
      list.push(match.bookId);
      assign.set(ageGroupId, list);
    }
    const names: string[] = [];
    for (const name of [...match.genreNames].sort()) {
      if (restrictedGenres.has(name.toLowerCase())) kept.add(name);
      else names.push(name);
    }
    if (names.length === 0) continue;
    const key = `${ageGroupId}\u0000${names.join('\u0000')}`;
    const group = removals.get(key) ?? { ageGroupId, bookIds: [], genreNames: names };
    group.bookIds.push(match.bookId);
    removals.set(key, group);
  }
  return { assign, genreRemovals: [...removals.values()], conflicts, alreadySet, keptGenres: [...kept].sort() };
}
