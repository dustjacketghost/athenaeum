import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookChangesService } from '../../common/book-changes/book-changes.service';
import type { RequestUser } from '../../common/types/request-user';
import type { BookService } from '../book/book.service';
import type { MetadataScoreService } from '../metadata-score/metadata-score.service';
import type { AgeGroupsRepository } from './age-groups.repository';
import { AgeGroupsService, DEFAULT_AGE_GROUPS, planFromGenres } from './age-groups.service';

const admin = { id: 1, isSuperuser: true, permissions: [] } as unknown as RequestUser;
const editor = {
  id: 2,
  isSuperuser: false,
  permissions: [],
  contentFilters: { includeTagIds: [], excludeTagIds: [], includeGenreIds: [], excludeGenreIds: [] },
} as unknown as RequestUser;
const row = (id: number, name: string, position = id) => ({ id, name, ages: null, icon: null, position, createdAt: new Date() });

function setup() {
  const repository = {
    isEmpty: vi.fn().mockResolvedValue(false),
    total: vi.fn().mockResolvedValue(4),
    insertMany: vi.fn().mockResolvedValue(undefined),
    list: vi.fn().mockResolvedValue([row(1, 'Middle Grade'), row(2, 'Young Adult')]),
    bookCounts: vi.fn().mockResolvedValue(new Map([[1, 4]])),
    find: vi.fn().mockResolvedValue(row(1, 'Middle Grade')),
    findByName: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockImplementation((values: { name: string }) => Promise.resolve(row(3, values.name))),
    update: vi.fn().mockImplementation((id: number, values: { name?: string }) => Promise.resolve(row(id, values.name ?? 'Kept'))),
    remove: vi.fn().mockResolvedValue(true),
    bookIdsWith: vi.fn().mockResolvedValue([7, 8]),
    reorder: vi.fn().mockResolvedValue(undefined),
    setForBooks: vi.fn().mockImplementation((ids: number[]) => Promise.resolve(ids)),
    visibleIds: vi.fn().mockImplementation((ids: number[]) => Promise.resolve(new Set(ids))),
    genreMatches: vi.fn().mockResolvedValue([]),
    assignIfUnset: vi.fn().mockImplementation((ids: number[]) => Promise.resolve(ids)),
    currentFor: vi.fn().mockImplementation((ids: number[]) => Promise.resolve(new Map(ids.map((id) => [id, 1])))),
    restrictedGenreNames: vi.fn().mockResolvedValue(new Set<string>()),
    limitsHiding: vi.fn().mockResolvedValue(0),
    findUser: vi.fn().mockResolvedValue({ id: 9, isSuperuser: false }),
    findLimit: vi.fn().mockResolvedValue(null),
    saveLimit: vi
      .fn()
      .mockImplementation((_u: number, hidden: number[], hideUnassigned: boolean) =>
        Promise.resolve(hidden.length || hideUnassigned ? { hiddenAgeGroupIds: hidden, hideUnassigned } : null),
      ),
  };
  const books = {
    verifyBookAccess: vi.fn().mockResolvedValue(undefined),
    resolveSelectionToIds: vi.fn().mockResolvedValue([5, 6]),
    bulkEditMetadata: vi.fn().mockResolvedValue({ updatedBooks: 2, fields: { genres: { updated: 2, skippedLocked: 0 } } }),
  };
  const changes = { notify: vi.fn() };
  const scores = { calculateAndSaveMany: vi.fn().mockResolvedValue(undefined) };
  const service = new AgeGroupsService(
    repository as unknown as AgeGroupsRepository,
    books as unknown as BookService,
    changes as unknown as BookChangesService,
    scores as unknown as MetadataScoreService,
  );
  return { service, repository, books, changes, scores };
}

describe('AgeGroupsService', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('adds the default list only to a server that has none', async () => {
    await ctx.service.onApplicationBootstrap();
    expect(ctx.repository.insertMany).not.toHaveBeenCalled();
    ctx.repository.isEmpty.mockResolvedValue(true);
    await ctx.service.onApplicationBootstrap();
    expect(ctx.repository.insertMany).toHaveBeenCalledWith(DEFAULT_AGE_GROUPS.map((group, position) => ({ ...group, position })));
  });

  it('keeps starting when the default list cannot be added', async () => {
    ctx.repository.isEmpty.mockRejectedValue(new Error('db down'));
    await expect(ctx.service.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('lists age groups, with book counts only when asked', async () => {
    await expect(ctx.service.list()).resolves.toEqual([expect.not.objectContaining({ bookCount: expect.anything() }), expect.anything()]);
    const counted = await ctx.service.list(true);
    expect(counted.map((g) => g.bookCount)).toEqual([4, 0]);
  });

  it('adds an age group with a tidied name, and refuses a name already taken', async () => {
    await expect(ctx.service.create('  Teen   Fiction ', ' Ages 13+ ', null)).resolves.toMatchObject({ name: 'Teen Fiction', bookCount: 0 });
    expect(ctx.repository.create).toHaveBeenCalledWith({ name: 'Teen Fiction', ages: 'Ages 13+', icon: null });
    ctx.repository.findByName.mockResolvedValue(row(1, 'Teen Fiction'));
    await expect(ctx.service.create('teen fiction', null, null)).rejects.toBeInstanceOf(ConflictException);
    await expect(ctx.service.create('   ', null, null)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a new age group once there are 200', async () => {
    ctx.repository.total.mockResolvedValue(200);
    await expect(ctx.service.create('Board Books', null, null)).rejects.toBeInstanceOf(BadRequestException);
    expect(ctx.repository.create).not.toHaveBeenCalled();
  });

  it('renames an age group and tells every viewer', async () => {
    await expect(ctx.service.update(1, { name: 'Tween', ages: '', icon: 'hugeicons:sprout' })).resolves.toMatchObject({ id: 1, name: 'Tween' });
    expect(ctx.repository.update).toHaveBeenCalledWith(1, { name: 'Tween', ages: null, icon: 'hugeicons:sprout' });
    expect(ctx.changes.notify).toHaveBeenCalledWith({ everyone: true });
  });

  it('reads back an unchanged age group, and fails for one that is gone', async () => {
    await expect(ctx.service.update(1, {})).resolves.toMatchObject({ id: 1 });
    ctx.repository.find.mockResolvedValue(null);
    await expect(ctx.service.update(8, {})).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes an age group, and fails for one that is gone', async () => {
    await ctx.service.remove(1);
    expect(ctx.changes.notify).toHaveBeenCalledWith({ everyone: true });
    ctx.repository.remove.mockResolvedValue(false);
    await expect(ctx.service.remove(1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to delete an age group that a person is limited from seeing', async () => {
    ctx.repository.limitsHiding.mockResolvedValue(2);
    await expect(ctx.service.remove(1)).rejects.toBeInstanceOf(ConflictException);
    expect(ctx.repository.remove).not.toHaveBeenCalled();
  });

  it('reorders only with every age group listed once', async () => {
    await ctx.service.reorder([2, 1]);
    expect(ctx.repository.reorder).toHaveBeenCalledWith([2, 1]);
    await expect(ctx.service.reorder([2])).rejects.toBeInstanceOf(BadRequestException);
    await expect(ctx.service.reorder([2, 2])).rejects.toBeInstanceOf(BadRequestException);
    await expect(ctx.service.reorder([2, 3])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sets one book after checking the person may edit it', async () => {
    await expect(ctx.service.setForBook(5, 1, editor)).resolves.toEqual({ ageGroupId: 1 });
    expect(ctx.books.verifyBookAccess).toHaveBeenCalledWith(5, editor, 'editor');
    expect(ctx.repository.setForBooks).toHaveBeenCalledWith([5], 1);
    expect(ctx.scores.calculateAndSaveMany).toHaveBeenCalledWith([5]);
    ctx.repository.find.mockResolvedValue(null);
    await expect(ctx.service.setForBook(5, 99, editor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('clears one book without looking up an age group', async () => {
    ctx.repository.setForBooks.mockResolvedValue([]);
    await expect(ctx.service.setForBook(5, null, editor)).resolves.toEqual({ ageGroupId: null });
    expect(ctx.repository.find).not.toHaveBeenCalled();
    expect(ctx.scores.calculateAndSaveMany).not.toHaveBeenCalled();
  });

  it('keeps a saved age group when its score update fails', async () => {
    ctx.scores.calculateAndSaveMany.mockRejectedValue(new Error('score down'));
    await expect(ctx.service.setForBook(5, 1, editor)).resolves.toEqual({ ageGroupId: 1 });
  });

  it('rescores the books of a deleted age group', async () => {
    await ctx.service.remove(1);
    expect(ctx.repository.bookIdsWith).toHaveBeenCalledWith(1);
    expect(ctx.scores.calculateAndSaveMany).toHaveBeenCalledWith([7, 8]);
  });

  it('sets many books, refusing when one is hidden from the person', async () => {
    await expect(ctx.service.setMany({ bookIds: [5, 6] }, 2, editor)).resolves.toEqual({ changed: 2 });
    expect(ctx.scores.calculateAndSaveMany).toHaveBeenCalledWith([5, 6]);
    ctx.repository.visibleIds.mockResolvedValue(new Set([5]));
    await expect(ctx.service.setMany({ bookIds: [5, 6] }, 2, editor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('logs and passes on a failed bulk change', async () => {
    ctx.repository.setForBooks.mockRejectedValue(new Error('boom'));
    await expect(ctx.service.setMany({ bookIds: [5, 6] }, null, admin)).rejects.toThrow('boom');
  });

  it('previews and moves genres into age groups, for superusers only', async () => {
    ctx.repository.genreMatches.mockResolvedValue([
      { bookId: 5, ageGroupIds: [1], genreNames: ['Middle Grade'], currentAgeGroupId: null },
      { bookId: 6, ageGroupIds: [1], genreNames: ['Middle Grade'], currentAgeGroupId: null },
      { bookId: 7, ageGroupIds: [1, 2], genreNames: ['Middle Grade', 'Young Adult'], currentAgeGroupId: null },
      { bookId: 8, ageGroupIds: [2], genreNames: ['Young Adult'], currentAgeGroupId: 1 },
    ]);
    await expect(ctx.service.previewFromGenres(admin)).resolves.toEqual({
      groups: [
        { ageGroupId: 1, name: 'Middle Grade', books: 2 },
        { ageGroupId: 2, name: 'Young Adult', books: 0 },
      ],
      conflicts: 1,
      alreadySet: 1,
      genreCleanup: 2,
      keptGenres: [],
    });
    await expect(ctx.service.moveFromGenres(true, admin)).resolves.toEqual({ assigned: 2, genresRemoved: 2, conflicts: 1, alreadySet: 1 });
    expect(ctx.repository.assignIfUnset).toHaveBeenCalledWith([5, 6], 1);
    expect(ctx.books.bulkEditMetadata).toHaveBeenCalledWith(
      [5, 6],
      expect.objectContaining({ genres: { mode: 'remove', values: ['Middle Grade'] } }),
      admin,
    );
    await expect(ctx.service.previewFromGenres(editor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctx.service.moveFromGenres(false, editor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("keeps a choice made meanwhile, and genres that a person's restrictions use", async () => {
    ctx.repository.genreMatches.mockResolvedValue([
      { bookId: 5, ageGroupIds: [1], genreNames: ['Middle Grade'], currentAgeGroupId: null },
      { bookId: 6, ageGroupIds: [1], genreNames: ['Middle Grade'], currentAgeGroupId: null },
      { bookId: 7, ageGroupIds: [4], genreNames: ['Adult'], currentAgeGroupId: null },
    ]);
    ctx.repository.restrictedGenreNames.mockResolvedValue(new Set(['adult']));
    ctx.repository.assignIfUnset.mockImplementation((ids: number[]) => Promise.resolve(ids.filter((id) => id !== 6)));
    ctx.repository.currentFor.mockResolvedValue(
      new Map([
        [5, 1],
        [6, 2],
      ]),
    );
    await expect(ctx.service.previewFromGenres(admin)).resolves.toMatchObject({ genreCleanup: 2, keptGenres: ['Adult'] });
    await expect(ctx.service.moveFromGenres(true, admin)).resolves.toMatchObject({ assigned: 2 });
    expect(ctx.books.bulkEditMetadata).toHaveBeenCalledTimes(1);
    expect(ctx.books.bulkEditMetadata).toHaveBeenCalledWith(
      [5],
      expect.objectContaining({ genres: { mode: 'remove', values: ['Middle Grade'] } }),
      admin,
    );
  });

  it('moves without touching genres when asked, and passes on a failure', async () => {
    ctx.repository.genreMatches.mockResolvedValue([{ bookId: 5, ageGroupIds: [1], genreNames: ['middle grade'], currentAgeGroupId: null }]);
    await expect(ctx.service.moveFromGenres(false, admin)).resolves.toMatchObject({ assigned: 1, genresRemoved: 0 });
    expect(ctx.books.bulkEditMetadata).not.toHaveBeenCalled();
    ctx.repository.genreMatches.mockRejectedValue(new Error('boom'));
    await expect(ctx.service.moveFromGenres(false, admin)).rejects.toThrow('boom');
  });

  it('reads and saves a person limit, keeping only age groups that exist', async () => {
    await expect(ctx.service.limitFor(9)).resolves.toEqual({ hiddenAgeGroupIds: [], hideUnassigned: false, exempt: false });
    await expect(ctx.service.setLimit(admin, 9, [2, 2, 77], true)).resolves.toEqual({ hiddenAgeGroupIds: [2], hideUnassigned: true, exempt: false });
    expect(ctx.repository.saveLimit).toHaveBeenCalledWith(9, [2], true);
    expect(ctx.changes.notify).toHaveBeenCalledWith({ userId: 9 });
    await expect(ctx.service.setLimit(admin, 9, [], false)).resolves.toEqual({ hiddenAgeGroupIds: [], hideUnassigned: false, exempt: false });
  });

  it('refuses a limit for a missing person, or on a superuser by someone who is not one', async () => {
    ctx.repository.findUser.mockResolvedValue(null);
    await expect(ctx.service.limitFor(9)).rejects.toBeInstanceOf(NotFoundException);
    await expect(ctx.service.setLimit(admin, 9, [], false)).rejects.toBeInstanceOf(NotFoundException);
    ctx.repository.findUser.mockResolvedValue({ id: 9, isSuperuser: true });
    await expect(ctx.service.setLimit(editor, 9, [1], false)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('planFromGenres', () => {
  it('assigns single matches, keeps existing choices, and counts conflicts', () => {
    const plan = planFromGenres([
      { bookId: 1, ageGroupIds: [3], genreNames: ['Young Adult'], currentAgeGroupId: null },
      { bookId: 2, ageGroupIds: [3], genreNames: ['young adult', 'Young Adult'], currentAgeGroupId: 3 },
      { bookId: 3, ageGroupIds: [3, 4], genreNames: ['Young Adult', 'Adult'], currentAgeGroupId: null },
      { bookId: 4, ageGroupIds: [4], genreNames: ['Adult'], currentAgeGroupId: 3 },
    ]);
    expect([...plan.assign]).toEqual([[3, [1]]]);
    expect(plan.genreRemovals).toEqual([
      { ageGroupId: 3, bookIds: [1], genreNames: ['Young Adult'] },
      { ageGroupId: 3, bookIds: [2], genreNames: ['Young Adult', 'young adult'] },
    ]);
    expect(plan.conflicts).toBe(1);
    expect(plan.alreadySet).toBe(1);
  });
});
