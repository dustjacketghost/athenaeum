import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ChapterAutoApplySettingsController } from './chapter-auto-apply-settings.controller';
import type { ChapterAutoApplySettingsService } from './chapter-auto-apply-settings.service';

const user = { id: 1 } as RequestUser;

describe('ChapterAutoApplySettingsController', () => {
  it('requires the edit metadata permission', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, ChapterAutoApplySettingsController)).toBe(Permission.LibraryEditMetadata);
  });

  it('reads the tolerance and saves a new one for the current user', async () => {
    const settings = {
      get: vi.fn().mockResolvedValue({ runtimeToleranceSeconds: 2 }),
      update: vi.fn().mockResolvedValue({ runtimeToleranceSeconds: 5 }),
    };
    const controller = new ChapterAutoApplySettingsController(settings as unknown as ChapterAutoApplySettingsService);

    await expect(controller.get(user)).resolves.toEqual({ runtimeToleranceSeconds: 2 });
    await expect(controller.update(user, { runtimeToleranceSeconds: 5 })).resolves.toEqual({ runtimeToleranceSeconds: 5 });
    expect(settings.get).toHaveBeenCalledWith(user);
    expect(settings.update).toHaveBeenCalledWith(user, 5);
  });
});
