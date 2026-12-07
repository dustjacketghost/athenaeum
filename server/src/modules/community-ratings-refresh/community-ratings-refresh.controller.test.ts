import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { CommunityRatingsRefreshController } from './community-ratings-refresh.controller';
import type { CommunityRatingsRefreshService } from './community-ratings-refresh.service';

describe('CommunityRatingsRefreshController', () => {
  it('requires the server-wide metadata permission', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, CommunityRatingsRefreshController)).toBe(Permission.ManageMetadataConfig);
  });

  it('reads the status, sets the schedule, starts a manual pass and cancels it', async () => {
    const service = {
      status: vi.fn().mockResolvedValue('status'),
      setSchedule: vi.fn().mockResolvedValue('scheduled'),
      start: vi.fn().mockResolvedValue('started'),
      cancel: vi.fn().mockResolvedValue('cancelled'),
    };
    const controller = new CommunityRatingsRefreshController(service as unknown as CommunityRatingsRefreshService);

    await expect(controller.status()).resolves.toBe('status');
    await expect(controller.setSchedule({ schedule: 'weekly' } as never)).resolves.toBe('scheduled');
    expect(service.setSchedule).toHaveBeenCalledWith('weekly');
    await expect(controller.run()).resolves.toBe('started');
    expect(service.start).toHaveBeenCalledWith('manual');
    await expect(controller.cancel()).resolves.toBe('cancelled');
  });
});
