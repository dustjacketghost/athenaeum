import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SeriesReviewController } from './series-review.controller';
import type { SeriesReviewService } from './series-review.service';

const user = { id: 2 } as RequestUser;

describe('SeriesReviewController', () => {
  it('requires the edit metadata permission', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, SeriesReviewController)).toBe(Permission.LibraryEditMetadata);
  });

  it('passes each request on to the service for the current user', async () => {
    const service = {
      findMixed: vi.fn().mockResolvedValue('mixed'),
      markFine: vi.fn().mockResolvedValue(undefined),
      unmarkFine: vi.fn().mockResolvedValue(undefined),
      findWaiting: vi.fn().mockResolvedValue('waiting'),
      resolveWaiting: vi.fn().mockResolvedValue('resolved'),
    };
    const controller = new SeriesReviewController(service as unknown as SeriesReviewService);
    const listDto = {} as never;

    await expect(controller.findMixed(user, listDto)).resolves.toBe('mixed');
    expect(service.findMixed).toHaveBeenCalledWith(user, listDto);
    await controller.markFine(user, 11);
    expect(service.markFine).toHaveBeenCalledWith(user, 11);
    await controller.unmarkFine(user, 11);
    expect(service.unmarkFine).toHaveBeenCalledWith(user, 11);
    await expect(controller.findWaiting(user, listDto)).resolves.toBe('waiting');
    expect(service.findWaiting).toHaveBeenCalledWith(user, listDto);
    const resolveDto = {} as never;
    await expect(controller.resolveWaiting(user, resolveDto)).resolves.toBe('resolved');
    expect(service.resolveWaiting).toHaveBeenCalledWith(user, resolveDto);
  });
});
