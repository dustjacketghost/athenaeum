import { describe, expect, it, vi } from 'vitest';
import { Permission } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { AgeGroupsController } from './age-groups.controller';
import type { AgeGroupsService } from './age-groups.service';
import { BookAgeGroupController } from './book-age-group.controller';
import { UserAgeGroupLimitController } from './user-age-group-limit.controller';

const admin = { id: 1, isSuperuser: true, permissions: [] } as unknown as RequestUser;
const reader = { id: 2, isSuperuser: false, permissions: [] } as unknown as RequestUser;
const metadataAdmin = { id: 3, isSuperuser: false, permissions: [Permission.ManageMetadataConfig] } as unknown as RequestUser;

function service() {
  return {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: 1 }),
    update: vi.fn().mockResolvedValue({ id: 1 }),
    remove: vi.fn().mockResolvedValue(undefined),
    reorder: vi.fn().mockResolvedValue([]),
    setMany: vi.fn().mockResolvedValue({ changed: 1 }),
    previewFromGenres: vi.fn().mockResolvedValue({ groups: [], conflicts: 0, alreadySet: 0 }),
    moveFromGenres: vi.fn().mockResolvedValue({ assigned: 0, genresRemoved: 0, conflicts: 0, alreadySet: 0 }),
    setForBook: vi.fn().mockResolvedValue({ ageGroupId: 1 }),
    limitFor: vi.fn().mockResolvedValue({ hiddenAgeGroupIds: [], hideUnassigned: false, exempt: false }),
    setLimit: vi.fn().mockResolvedValue({ hiddenAgeGroupIds: [1], hideUnassigned: false, exempt: false }),
  };
}

describe('AgeGroupsController', () => {
  it('counts books only for people who manage the list', async () => {
    const s = service();
    const controller = new AgeGroupsController(s as unknown as AgeGroupsService);
    await controller.list('true', reader);
    await controller.list('true', metadataAdmin);
    await controller.list('true', admin);
    await controller.list(undefined, admin);
    expect(s.list.mock.calls).toEqual([[false], [true], [true], [false]]);
  });

  it('passes list changes, bulk changes and the genre move to the service', async () => {
    const s = service();
    const controller = new AgeGroupsController(s as unknown as AgeGroupsService);
    await controller.create({ name: 'Teen' });
    expect(s.create).toHaveBeenCalledWith('Teen', null, null);
    await controller.create({ name: 'Teen', ages: 'Ages 13+', icon: 'hugeicons:sprout' });
    expect(s.create).toHaveBeenLastCalledWith('Teen', 'Ages 13+', 'hugeicons:sprout');
    await controller.update(4, { name: 'Tween' });
    expect(s.update).toHaveBeenCalledWith(4, { name: 'Tween' });
    await controller.remove(4);
    expect(s.remove).toHaveBeenCalledWith(4);
    await controller.reorder({ ids: [2, 1] });
    expect(s.reorder).toHaveBeenCalledWith([2, 1]);
    await controller.setMany({ bookIds: [5], ageGroupId: 2 }, admin);
    expect(s.setMany).toHaveBeenCalledWith({ bookIds: [5] }, 2, admin);
    await controller.previewFromGenres(admin);
    expect(s.previewFromGenres).toHaveBeenCalledWith(admin);
    await controller.moveFromGenres({ removeGenres: true }, admin);
    expect(s.moveFromGenres).toHaveBeenCalledWith(true, admin);
  });
});

describe('BookAgeGroupController', () => {
  it('sets one book', async () => {
    const s = service();
    await new BookAgeGroupController(s as unknown as AgeGroupsService).set(7, { ageGroupId: null }, admin);
    expect(s.setForBook).toHaveBeenCalledWith(7, null, admin);
  });
});

describe('UserAgeGroupLimitController', () => {
  it('reads and saves one person limit', async () => {
    const s = service();
    const controller = new UserAgeGroupLimitController(s as unknown as AgeGroupsService);
    await controller.get(9);
    expect(s.limitFor).toHaveBeenCalledWith(9);
    await controller.update(9, { hiddenAgeGroupIds: [1], hideUnassigned: false }, admin);
    expect(s.setLimit).toHaveBeenCalledWith(admin, 9, [1], false);
  });
});
