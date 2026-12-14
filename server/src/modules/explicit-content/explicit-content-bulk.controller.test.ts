import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { ExplicitContentBulkController } from './explicit-content-bulk.controller';
import type { ExplicitContentService } from './explicit-content.service';

const user = { id: 3 } as RequestUser;

describe('ExplicitContentBulkController', () => {
  const service = {
    setMany: vi.fn().mockResolvedValue({ changed: 2 }),
  };
  const controller = new ExplicitContentBulkController(service as unknown as ExplicitContentService);

  it('passes the selection apart from the chosen value', async () => {
    await expect(controller.setMany({ bookIds: [5, 6], explicit: true }, user)).resolves.toEqual({ changed: 2 });
    expect(service.setMany).toHaveBeenCalledWith({ bookIds: [5, 6] }, true, user);
  });
});
