import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BookRequestSavedViewController } from './book-request-saved-view.controller';
import type { BookRequestSavedViewService } from './book-request-saved-view.service';

const user = { id: 8 } as RequestUser;

describe('BookRequestSavedViewController', () => {
  it('requires book request access', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, BookRequestSavedViewController)).toBe(Permission.BookRequestAccess);
  });

  it("lists, saves and removes only the current user's views", async () => {
    const service = {
      list: vi.fn().mockResolvedValue(['view']),
      save: vi.fn().mockResolvedValue('saved'),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const controller = new BookRequestSavedViewController(service as unknown as BookRequestSavedViewService);
    const filters = { status: ['pending'] };

    await expect(controller.list(user)).resolves.toEqual(['view']);
    await expect(controller.save({ name: 'Waiting', filters } as never, user)).resolves.toBe('saved');
    await controller.remove(4, user);
    expect(service.list).toHaveBeenCalledWith(8);
    expect(service.save).toHaveBeenCalledWith(8, 'Waiting', filters);
    expect(service.remove).toHaveBeenCalledWith(8, 4);
  });
});
